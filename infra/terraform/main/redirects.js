// CloudFront Function (cloudfront-js-2.0) that answers the website's redirects before
// anything is served. The app fills the key-value store; see
// serverless/app/src/features/domain/redirects.ts for what it holds.
import cf from "cloudfront";

const store = cf.kvs();

// Pages the website serves itself.
const ownPages =
  /^\/(|about|be-a-presenter|sponsors|organizers|events|index\.html|logo\.svg|(assets|images)\/.*)$/;

// The value held for this path, or null.
async function read(key) {
  try {
    return await store.get(key);
  } catch (error) {
    return null;
  }
}

function redirect(status, location) {
  return {
    statusCode: Number(status),
    statusDescription: status === "301" ? "Moved Permanently" : "Found",
    headers: {
      location: { value: location },
      // Browsers would otherwise remember a 301 after it is changed.
      "cache-control": { value: "no-cache" }
    }
  };
}

async function handler(event) {
  const request = event.request;
  const path = request.uri.replace(/\/+$/, "") || "/";
  if (ownPages.test(path)) {
    return request;
  }

  // "status target"
  const found = await read(path);
  if (!found) {
    return request;
  }
  const parts = found.split(" ");
  return redirect(parts[0], parts[1]);
}
