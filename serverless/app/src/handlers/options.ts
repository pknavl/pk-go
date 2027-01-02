import type { APIGatewayProxyStructuredResultV2 } from "aws-lambda";

export function optionsHandler(): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: 204,
    headers: {
      "access-control-allow-headers": "authorization,content-type,x-recent-writes",
      "access-control-allow-methods": "DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT",
      "access-control-allow-origin": "*"
    }
  };
}
