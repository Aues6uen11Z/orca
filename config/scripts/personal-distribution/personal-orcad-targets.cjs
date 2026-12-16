const PERSONAL_ORCAD_TEMPLATE_TARGETS = Object.freeze([
  'darwin-arm64',
  'linux-x64-glibc',
  'win32-x64'
])

function isPersonalOrcadTemplate(env = process.env) {
  return env.ORCA_ORCAD_PERSONAL_TARGETS === '1' || env.ORCA_PERSONAL_BUILD === '1'
}

function defaultOrcadTemplateTargets(allTargets, env = process.env) {
  return isPersonalOrcadTemplate(env) ? PERSONAL_ORCAD_TEMPLATE_TARGETS : allTargets
}

module.exports = {
  PERSONAL_ORCAD_TEMPLATE_TARGETS,
  isPersonalOrcadTemplate,
  defaultOrcadTemplateTargets
}
