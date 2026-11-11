const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
const number = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const clamp = value => Math.min(100, number(value));
const average = values => values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;

export function preparednessClassification(score) {
  if (score >= 90) return 'Highly Prepared';
  if (score >= 75) return 'Prepared';
  if (score >= 60) return 'Moderately Prepared';
  if (score >= 40) return 'Needs Improvement';
  return 'Critically Unprepared';
}

export function riskClassification(score) {
  if (score >= 75) return 'Critical Risk';
  if (score >= 50) return 'High Risk';
  if (score >= 25) return 'Moderate Risk';
  return 'Low Risk';
}

export function computePreparednessScore(answers = [], questions = []) {
  const byQuestion = new Map((Array.isArray(answers) ? answers : Object.entries(answers).map(([question_id, response_value]) => ({question_id, response_value}))).map(answer => [String(answer.question_id), answer]));
  const activeQuestions = questions.filter(question => ![0, '0', false].includes(question.is_active));
  let earned = 0, possible = 0;
  const missingData = [];
  // Include every active question in the denominator. Incomplete answers cannot
  // accidentally produce a 100% score, unlike the legacy SQL join.
  for (const question of activeQuestions) {
    const answer = byQuestion.get(String(question.id));
    const maxScore = number(question.max_score ?? 4), weight = number(question.weight ?? 1);
    possible += maxScore * weight;
    if (!answer || answer.response_value === '' || answer.response_value === null || answer.response_value === undefined) { missingData.push(String(question.id)); continue; }
    if (!['string', 'number'].includes(typeof answer.response_value) || (typeof answer.response_value === 'string' && !answer.response_value.trim())) throw new RangeError(`Answer for question ${question.id} must be a number.`);
    const response = Number(answer.response_value);
    if (!Number.isFinite(response) || response < 0 || response > maxScore) throw new RangeError(`Answer for question ${question.id} must be between 0 and ${maxScore}.`);
    earned += response * weight;
  }
  if (!activeQuestions.length || possible === 0) missingData.push('assessment_questions');
  const score = possible > 0 ? round(earned / possible * 100) : 0;
  return {score, percentage_score: score, classification: preparednessClassification(score), earned: round(earned), possible: round(possible), complete: missingData.length === 0, missingData};
}

export function computeRiskScore({hazards = [], population = null, incidents = [], equipment = [], evacuationCenters = [], preparednessScore = null, now = new Date()} = {}) {
  const missingData = [];
  const validatedHazards = hazards.filter(item => item.validation_status === 'Validated');
  if (!validatedHazards.length) missingData.push('validated_hazards');
  const hazardScore = round(average(validatedHazards.map(item => Math.min(5, number(item.severity_score)) * Math.min(5, number(item.likelihood_score)) / 25 * 100)));
  let vulnerabilityScore = 0;
  const populationTotal = number(population?.population_total);
  if (populationTotal > 0) {
    const vulnerable = ['senior_citizens','pwd_count','children_count','pregnant_women','bedridden_residents'].reduce((sum, field) => sum + number(population[field]), 0);
    const ratio = vulnerable / populationTotal * 100;
    const familyImpact = Math.min(40, number(population.families_at_risk) / Math.max(1, populationTotal / 4) * 40);
    vulnerabilityScore = round(Math.min(100, ratio * 0.60 + familyImpact));
  } else missingData.push('population');
  const cutoff = new Date(now); cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 5);
  const validIncidents = incidents.filter(item => {
    const date = new Date(item.incident_date);
    return Number.isFinite(date.getTime()) && date >= cutoff && date <= now;
  });
  if (!incidents.length) missingData.push('incident_history');
  const historicalScore = round(Math.min(100, validIncidents.length * 8 + average(validIncidents.map(item => Math.min(5, number(item.severity_score)))) * 12));
  const usable = equipment.reduce((sum, item) => sum + number(item.usable_quantity), 0);
  const required = equipment.reduce((sum, item) => sum + number(item.required_quantity), 0);
  if (!equipment.length || !required) missingData.push('equipment_requirements');
  const equipmentAdequacy = required > 0 ? Math.min(100, usable / required * 100) : 0;
  const usableCapacity = evacuationCenters.filter(item => ['Available','Limited'].includes(item.status)).reduce((sum, item) => sum + number(item.usable_capacity), 0);
  if (!evacuationCenters.length) missingData.push('evacuation_centers');
  const peopleAtRisk = number(population?.families_at_risk) * 4;
  const capacityAdequacy = peopleAtRisk > 0 ? Math.min(100, usableCapacity / peopleAtRisk * 100) : usableCapacity > 0 ? 100 : 0;
  const capacityDeficiency = round(100 - (equipmentAdequacy * 0.60 + capacityAdequacy * 0.40));
  if (preparednessScore === null || preparednessScore === undefined) missingData.push('validated_assessment');
  const prepared = clamp(preparednessScore);
  const preparednessDeficiency = round(100 - prepared);
  const riskScore = round(hazardScore * 0.30 + vulnerabilityScore * 0.25 + historicalScore * 0.20 + preparednessDeficiency * 0.15 + capacityDeficiency * 0.10);
  const riskLevel = riskClassification(riskScore);
  const priority = riskScore >= 75 && prepared < 40 ? 'Immediate Action Required' : riskScore >= 50 ? 'High Priority Intervention' : riskScore >= 25 ? 'Improvement Recommended' : prepared >= 75 ? 'Maintain and Monitor' : 'Monitoring Required';
  const result = {hazardScore, vulnerabilityScore, historicalScore, preparednessScore: prepared, preparednessDeficiency, capacityDeficiency, riskScore, riskLevel, priority, missingData, complete: missingData.length === 0};
  result.recommendations = generateRecommendations(result);
  return result;
}

export function generateRecommendations({riskLevel, preparednessScore, hazardScore, capacityDeficiency, missingData = []}) {
  const items = [];
  const add = (category, recommendation_text, priority) => items.push({category, recommendation_text, priority, generated_by: 'System'});
  if (missingData.length) add('Data validation', 'Complete and validate missing records before using this provisional score for operational decisions.', 'High');
  if (riskLevel === 'Critical Risk') add('Immediate Intervention', 'Conduct urgent MDRRMO technical review, prioritize resource deployment, and schedule a rapid reassessment.', 'Critical');
  if (hazardScore >= 60) add('Hazard Preparedness', 'Strengthen warning dissemination, hazard mapping, evacuation planning, and community orientation for identified high-exposure hazards.', 'High');
  if (capacityDeficiency >= 50) add('Resource Capacity', 'Review evacuation capacity and procure or repair essential rescue, communication, and first-aid equipment.', 'High');
  if (preparednessScore < 60) add('Preparedness Improvement', 'Update the barangay preparedness plan, conduct disaster drills, complete documentation, and address deficient assessment indicators.', 'High');
  if (!items.length) add('Monitoring', 'Maintain current preparedness measures, inspect resources regularly, and continue scheduled drills and data updates.', 'Routine');
  return items;
}
