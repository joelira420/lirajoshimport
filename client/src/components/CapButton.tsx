type Props = {
  label: string; // the title above the cap, e.g. "ENGAGED"
  text: string; // the word on the cap, e.g. "BRAKE"
  on: boolean; // true while the product reports this button pressed
  tone: "red" | "green"; // the color of the glow
};

// A rocker-style key cap. When its button is pressed it lifts up and glows.
export default function CapButton({ label, text, on, tone }: Props) {
  return (
    <div className="cap">
      <div className="cap-label">{label}</div>
      <div className="cap-stage">
        <div className={`cap-key tone-${tone}${on ? " on" : ""}`}>
          <span className="cap-grip" />
          <span className="cap-grip" />
          <span className="cap-grip" />
          <span className="cap-text">{text}</span>
        </div>
        <div className="cap-socket" />
      </div>
    </div>
  );
}