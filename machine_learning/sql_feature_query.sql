-- Run or adapt this query in phpMyAdmin to inspect model-ready feature records.
SELECT
    b.name AS barangay,
    rs.assessment_period_id,
    rs.hazard_exposure,
    rs.vulnerability_score,
    rs.historical_incident_score,
    rs.preparedness_deficiency,
    rs.capacity_deficiency,
    rs.risk_score,
    rs.priority_level
FROM risk_scores rs
JOIN barangays b ON b.id = rs.barangay_id
ORDER BY rs.computed_at DESC;
