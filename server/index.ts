import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createSession,
  deleteSession,
  ensureDefaultAdminUser,
  getSessionUser,
  hashPassword,
  parseCookies,
  requireAuth,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
} from './auth.ts';
import {
  DB_PATH,
  db,
  deleteAssessmentRecord,
  deleteAttendanceRecord,
  deleteExpenseRecord,
  deleteStudentRecord,
  getAllAssessments,
  getAllAttendance,
  getAllExpenses,
  getAllStudents,
  getTrainer,
  initDatabase,
  insertAssessmentRecord,
  insertAttendanceRecord,
  insertExpenseRecord,
  insertStudent,
  updateAssessmentRecord,
  updateAttendanceRecord,
  updateExpenseRecord,
  updateStudentRecord,
  upsertTrainer,
} from './db.ts';

initDatabase();
const adminInfo = ensureDefaultAdminUser();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// Public health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    db: 'sqlite',
    dbPath: path.basename(DB_PATH),
    timestamp: new Date().toISOString(),
  });
});

// Auth routes
app.get('/api/auth/me', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const user = getSessionUser(cookies[SESSION_COOKIE_NAME]);
  if (!user) {
    res.status(401).json({ authenticated: false });
    return;
  }
  res.json({ authenticated: true, user });
});

app.post('/api/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    res.status(400).json({ error: 'Informe usuário e senha.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id, username, password_hash, role FROM users WHERE username = ?')
    .get(username) as { id: number; username: string; password_hash: string; role: string } | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    return;
  }

  const session = createSession(userRow.id);
  setSessionCookie(req, res, session.token);

  res.json({
    authenticated: true,
    user: { id: userRow.id, username: userRow.username, role: userRow.role },
  });
});

app.post('/api/auth/logout', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  deleteSession(cookies[SESSION_COOKIE_NAME]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newUsername = String(req.body?.newUsername || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword) {
    res.status(400).json({ error: 'Informe a senha atual.' });
    return;
  }

  if (newPassword && newPassword.length < 4) {
    res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id, username, password_hash FROM users WHERE id = ?')
    .get(req.user!.id) as { id: number; username: string; password_hash: string } | undefined;

  if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
    res.status(401).json({ error: 'Senha atual incorreta.' });
    return;
  }

  const updatedUsername = newUsername || userRow.username;
  const updatedHash = newPassword ? hashPassword(newPassword) : userRow.password_hash;
  const now = new Date().toISOString();

  db.prepare('UPDATE users SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?').run(
    updatedUsername,
    updatedHash,
    now,
    userRow.id
  );

  res.json({ ok: true, username: updatedUsername });
});

// Protected CRM API routes
app.get('/api/bootstrap', requireAuth, (_req, res) => {
  res.json({
    trainer: getTrainer(),
    students: getAllStudents(),
    attendance: getAllAttendance(),
    expenses: getAllExpenses(),
    assessments: getAllAssessments(),
  });
});

app.put('/api/trainer', requireAuth, (req, res) => {
  const trainer = upsertTrainer(req.body);
  res.json(trainer);
});

app.post('/api/students', requireAuth, (req, res) => {
  const student = insertStudent(req.body);
  res.status(201).json(student);
});

app.put('/api/students/:id', requireAuth, (req, res) => {
  const student = updateStudentRecord({ ...req.body, id: req.params.id });
  res.json(student);
});

app.delete('/api/students/:id', requireAuth, (req, res) => {
  deleteStudentRecord(req.params.id);
  res.json({ ok: true });
});

app.post('/api/attendance', requireAuth, (req, res) => {
  const result = insertAttendanceRecord(req.body);
  res.status(201).json(result);
});

app.put('/api/attendance/:id', requireAuth, (req, res) => {
  const result = updateAttendanceRecord({ ...req.body, id: req.params.id });
  if (!result.log) {
    res.status(404).json({ error: 'Registro de presença não encontrado.' });
    return;
  }
  res.json(result);
});

app.delete('/api/attendance/:id', requireAuth, (req, res) => {
  const result = deleteAttendanceRecord(req.params.id);
  if (!result.deleted) {
    res.status(404).json({ error: 'Registro de presença não encontrado.' });
    return;
  }
  res.json(result);
});

app.post('/api/expenses', requireAuth, (req, res) => {
  const expense = insertExpenseRecord(req.body);
  res.status(201).json(expense);
});

app.put('/api/expenses/:id', requireAuth, (req, res) => {
  const result = updateExpenseRecord(req.params.id, req.body);
  if (!result.expense) {
    res.status(404).json({ error: 'Lançamento financeiro não encontrado.' });
    return;
  }
  res.json(result);
});

app.delete('/api/expenses/:id', requireAuth, (req, res) => {
  deleteExpenseRecord(req.params.id);
  res.json({ ok: true });
});

app.post('/api/assessments', requireAuth, (req, res) => {
  const assessment = insertAssessmentRecord(req.body);
  res.status(201).json(assessment);
});

app.put('/api/assessments/:id', requireAuth, (req, res) => {
  const assessment = updateAssessmentRecord({ ...req.body, id: req.params.id });
  res.json(assessment);
});

app.delete('/api/assessments/:id', requireAuth, (req, res) => {
  deleteAssessmentRecord(req.params.id);
  res.json({ ok: true });
});

// Serve built frontend in production
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  console.log(`[PT Manager Pro] Servidor rodando em http://${HOST}:${PORT}`);
  console.log(`[PT Manager Pro] Banco SQLite: ${DB_PATH}`);
  if (adminInfo.defaultPasswordUsed) {
    console.log(
      `[PT Manager Pro] Usuário inicial criado -> login: "${adminInfo.username}" | senha padrão: "pt123456" (altere no Perfil ou via ADMIN_PASSWORD)`
    );
  }
});
