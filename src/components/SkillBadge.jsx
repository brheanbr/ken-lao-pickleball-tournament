export default function SkillBadge({ skill }) {
  return <span className={`badge badge-${skill.toLowerCase()}`}>{skill}</span>;
}
