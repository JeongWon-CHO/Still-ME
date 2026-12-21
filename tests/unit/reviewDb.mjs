const { DatabaseSync } = process.getBuiltinModule('node:sqlite');

export function reviewDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE reviews (
    owner TEXT NOT NULL, cycle TEXT NOT NULL, period TEXT NOT NULL,
    answers TEXT NOT NULL, done INTEGER NOT NULL,
    goal_assessments TEXT NOT NULL DEFAULT '[]', draft_step TEXT,
    PRIMARY KEY (owner, cycle, period)
  );
  CREATE TABLE yearly_goals (owner TEXT, year INTEGER, data TEXT);`);
  return {
    getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...args) ?? null,
    getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args),
    runAsync: async (sql, ...args) => db.prepare(sql).run(...args),
    close: () => db.close(),
  };
}
