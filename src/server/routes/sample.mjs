export async function handleSample({ req, res, project, body, json }) {
  /** @type {import("../../shared/project-api-contract.js").SampleInput} */
  const input = await body(req);
  const sample =
    input.socketioExample === true
      ? (
          await import("../../socketio-example-sample.mjs")
        ).sampleSocketIOExample(project, input.schema ?? {})
      : (await import("../../mock-fields.mjs")).sampleProjectSchema(
          project,
          input.schema ?? {},
        );
  /** @satisfies {import("../../shared/project-api-contract.js").SampleReply} */
  const reply = { sample };
  return json(res, 200, reply);
}
