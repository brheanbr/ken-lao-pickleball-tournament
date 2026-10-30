/** A small medal on a ribbon, numbered with the place (0 for 1st). */
export default function Medal({ place }) {
  return (
    <svg className="medal" viewBox="0 0 24 30" aria-hidden="true">
      <path className="medal-ribbon" d="M6 0h5l3 9h-5zM18 0h-5l-3 9h5z" />
      <circle className="medal-disc" cx="12" cy="19" r="9" />
      <circle className="medal-ring" cx="12" cy="19" r="6.5" />
      <text x="12" y="22.6" textAnchor="middle">
        {place + 1}
      </text>
    </svg>
  );
}
