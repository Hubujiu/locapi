export function selectedEnvironment(project, environmentId) {
  const environments = project.environments || [];
  const selected =
    environmentId || project.currentEnvironmentId || environments[0]?.id;
  const env = environments.find((e) => e.id === selected);
  if (!env) throw Error("环境不存在");
  return env;
}
