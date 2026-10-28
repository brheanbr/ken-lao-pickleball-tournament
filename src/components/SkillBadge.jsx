import { SKILL_LEVELS } from '../constants/skillLevels';

/**
 * Shows a skill level as rising bars, like a signal icon: one bar per level,
 * lit up to the player's level.
 */
export default function SkillBadge({ skill }) {
  const level = SKILL_LEVELS.indexOf(skill) + 1;

  return (
    <span
      className={`skill-bars skill-${skill.toLowerCase()}`}
      role="img"
      aria-label={`${skill} level`}
      title={skill}
    >
      {SKILL_LEVELS.map((name, i) => (
        <span key={name} className={i < level ? 'skill-bar lit' : 'skill-bar'} />
      ))}
    </span>
  );
}
