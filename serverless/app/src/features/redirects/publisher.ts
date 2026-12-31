import {
  CloudFrontKeyValueStoreClient,
  DescribeKeyValueStoreCommand,
  ListKeysCommand,
  UpdateKeysCommand
} from "@aws-sdk/client-cloudfront-keyvaluestore";
// The key-value store API is global and signs with SigV4A, which this adds to the SDK.
import "@aws-sdk/signature-v4a";

/** Makes the key-value store CloudFront reads hold exactly these entries. */
export type PublishRedirects = (entries: Map<string, string>) => Promise<void>;

/** The most changes one call takes. */
const BATCH = 50;

export function createRedirectPublisher(
  storeArn = process.env.REDIRECTS_KVS_ARN,
  client = new CloudFrontKeyValueStoreClient({})
): PublishRedirects {
  return async (entries) => {
    if (!storeArn) {
      throw new Error("REDIRECTS_KVS_ARN is not set");
    }

    const held = new Map<string, string>();
    let NextToken: string | undefined;
    do {
      const page = await client.send(
        new ListKeysCommand({ KvsARN: storeArn, MaxResults: BATCH, NextToken })
      );
      for (const item of page.Items ?? []) {
        held.set(item.Key!, item.Value!);
      }
      NextToken = page.NextToken;
    } while (NextToken);

    const changes = [
      ...[...entries]
        .filter(([key, value]) => held.get(key) !== value)
        .map(([Key, Value]) => ({ Key, Value })),
      ...[...held.keys()]
        .filter((key) => !entries.has(key))
        .map((Key) => ({ Key, Value: undefined }))
    ];
    if (changes.length === 0) {
      return;
    }

    let { ETag } = await client.send(new DescribeKeyValueStoreCommand({ KvsARN: storeArn }));
    for (let start = 0; start < changes.length; start += BATCH) {
      const batch = changes.slice(start, start + BATCH);
      ({ ETag } = await client.send(
        new UpdateKeysCommand({
          KvsARN: storeArn,
          IfMatch: ETag,
          Puts: batch.flatMap(({ Key, Value }) => (Value === undefined ? [] : [{ Key, Value }])),
          Deletes: batch.flatMap(({ Key, Value }) => (Value === undefined ? [{ Key }] : []))
        })
      ));
    }
  };
}
