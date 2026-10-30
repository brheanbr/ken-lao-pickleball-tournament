import { useId } from 'react';

/** A row of pill-shaped radio buttons. */
export default function Choice({ label, options, value, onChange, disabled = false }) {
  const name = useId();
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend>{label}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label key={option} className={value === option ? 'is-checked' : ''}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
