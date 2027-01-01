import { inspectGrpcSchema } from "../../grpc-schema.mjs";

export async function handleGrpcSchema({ req, res, body, json }) {
  return json(res, 200, inspectGrpcSchema(await body(req)));
}

export async function handleGrpcRequestExample({
  req,
  res,
  body,
  json,
  loadGrpcRequestExample,
}) {
  const { generateGrpcRequestExample } = await loadGrpcRequestExample();
  return json(res, 200, generateGrpcRequestExample(await body(req)));
}
