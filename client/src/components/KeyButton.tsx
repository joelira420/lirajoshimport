type Props = { label: string; on: boolean; tone?: "red" };

// A push-button key. It lights up while "on" is true.
export default function KeyButton({ label, on, tone }: Props) {
  return (
    <div className={`key${on ? " on" : ""}${tone ? ` tone-${tone}` : ""}`}>{label}</div>
  );
}