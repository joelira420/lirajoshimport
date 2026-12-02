import type { Tone } from "../products";

type Props = { label: string; on: boolean; tone: Tone };

// A small box with a label and an LED. The LED lights up while "on" is true.
export default function LampButton({ label, on, tone }: Props) {
  return (
    <div className={`lamp-btn tone-${tone}${on ? " on" : ""}`}>
      <span className="lamp-label">{label}</span>
      <span className="lamp-led" />
    </div>
  );
}