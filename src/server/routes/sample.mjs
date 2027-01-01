export async function handleSample({ req, res, project, body, json }) {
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
  return json(res, 200, { sample });
}
