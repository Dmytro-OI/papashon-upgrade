import { statuses } from './lib';
export function ErrorBox({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="error">
      {error}
    </div>
  ) : null;
}
export function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{text}</h3>
      {children}
    </div>
  );
}
export function Badge({ status }: { status: string }) {
  return <span className={'badge ' + status}>{statuses[status] ?? status}</span>;
}
