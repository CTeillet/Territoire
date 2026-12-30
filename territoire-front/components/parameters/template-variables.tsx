/** Variables utilisables dans un message type, affichées sous son champ. */
export function TemplateVariables({ names }: { names: string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      Variables :
      {names.map((name) => (
        <code
          key={name}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground"
        >
          {`{{ ${name} }}`}
        </code>
      ))}
    </div>
  );
}
