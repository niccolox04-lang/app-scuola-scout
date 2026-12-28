export function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={`star ${n <= value ? "on" : ""}`}
          onClick={() => onChange(n)}
          aria-label={`${n} stelle`}
        >★</button>
      ))}
    </div>
  );
}
