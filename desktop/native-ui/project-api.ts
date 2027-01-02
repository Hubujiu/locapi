import {
  executeEndpoint,
  sampleEndpoint,
  type ExecuteInput,
  type ExecuteReply,
  type SampleInput,
  type SampleReply,
} from "../../src/shared/project-api-contract.js";

type Post<T> = (
  path: string,
  method: string,
  input: unknown,
  signal?: AbortSignal,
) => Promise<T>;

export function postSample(
  api: Post<SampleReply>,
  projectPath: string,
  input: SampleInput,
  signal?: AbortSignal,
) {
  const path = projectPath + sampleEndpoint.suffix;
  return signal === undefined
    ? api(path, sampleEndpoint.method, input)
    : api(path, sampleEndpoint.method, input, signal);
}

export function postExecute(
  api: Post<ExecuteReply>,
  projectPath: string,
  input: ExecuteInput,
) {
  return api(
    projectPath + executeEndpoint.suffix,
    executeEndpoint.method,
    input,
  );
}
