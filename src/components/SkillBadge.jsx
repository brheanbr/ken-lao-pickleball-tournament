import { SKILL_LEVELS } from '../constants/skillLevels';

/**
 * Shows a skill level as rising bars, like a signal icon, lit up to the
 * player's level, followed by the level's name.
 */
export default function SkillBadge({ skill, showLabel = true }) {
  const level = SKILL_LEVELS.indexOf(skill) + 1;

  return (
    <span className={`skill skill-${skill.toLowerCase()}`}>
      <span className="skill-bars" aria-hidden="true">
        {SKILL_LEVELS.map((name, i) => (
          <span key={name} className={i < level ? 'skill-bar lit' : 'skill-bar'} />
        ))}
      </span>
      {showLabel ? (
        <span className="skill-label">{skill}</span>
      ) : (
        <span className="visually-hidden">{skill}</span>
      )}
    </span>
  );
}
