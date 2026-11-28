export function PageHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="page-heading">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

export function PreviewNote({ children }: { children: React.ReactNode }) {
  return <p className="preview-note">{children}</p>;
}
