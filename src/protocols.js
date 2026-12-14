export function ruleMatches(rule, answers) {
  const when = rule.when || {};
  if (when.complaint && !(answers.complaints || []).includes(when.complaint)) return false;
  if (when.species && !(Array.isArray(when.species) ? when.species.includes(answers.species) : answers.species === when.species)) return false;
  if (when.visitType && answers.visitType !== when.visitType) return false;
  return Object.entries(when.answers || {}).every(([key, expected]) =>
    Array.isArray(expected) ? expected.includes(answers[key]) : answers[key] === expected
  );
}

export function selectRouting(call, configuration) {
  const answers = call.answers || {};
  let emergency = (configuration?.emergencyRules || []).find(rule => ruleMatches(rule, answers));
  if (emergency && answers.species === 'Другое' && configuration?.exoticEmergency) emergency = { ...emergency, ...configuration.exoticEmergency };
  const seen = new Set();
  const routes = (configuration?.rules || []).filter(rule => {
    const complaint = rule.when?.complaint || rule.id;
    if (seen.has(complaint) || !ruleMatches(rule, answers)) return false;
    seen.add(complaint);
    return true;
  });
  const route = routes.length > 1 ? {
    informational: routes.every(item => item.informational),
    direction: [...new Set(routes.map(item => item.direction))].join('; '),
    specialist: [...new Set(routes.map(item => item.specialist))].join('; '),
    reason: routes.map(item => item.reason).join(' '),
    visitType: [...new Set(routes.map(item => item.visitType))].join('; '),
    urgency: [...new Set(routes.map(item => item.urgency))].join('; ')
  } : routes[0];
  return { emergency, route, routes, configured: Boolean(emergency || route) };
}

export function guidanceFor(call, configuration) {
  const answers = call.answers || {};
  return (configuration || []).filter(topic => topic.when ? ruleMatches(topic, answers) :
    topic.complaints.some(id => (answers.complaints || []).includes(id))
  ).map(topic => ({ ...topic, alerts: (topic.rules || []).filter(rule => ruleMatches(rule, answers)) }));
}
