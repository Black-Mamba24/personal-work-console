import "./app.css";

export function App() {
  return (
    <main className="app-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">Personal Work Console</p>
          <h1>个人工作台</h1>
        </div>
      </header>
      <section aria-label="工作台" className="workbench-placeholder">
        工作台加载中
      </section>
    </main>
  );
}
