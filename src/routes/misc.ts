import { Router } from 'express';
import { query, queryOne, execute } from '../db';
import { authMiddleware, requireRole } from '../middleware/auth';

// ===== SCHEDULES =====
export const scheduleRouter = Router();

scheduleRouter.get('/', authMiddleware, async (req, res) => {
  const { year, month } = req.query;
  let where = '1=1';
  const params: any[] = [];
  if (year && month) {
    where = 'YEAR(start_date)=? AND MONTH(start_date)=?';
    params.push(year, month);
  }
  const rows = await query(
    `SELECT s.*, u.name as author_name FROM schedules s LEFT JOIN users u ON s.author_id=u.id WHERE ${where} ORDER BY start_date`,
    params
  );
  res.json(rows);
});

scheduleRouter.post('/', authMiddleware, requireRole('admin', 'professor'), async (req, res) => {
  const { title, description, startDate, endDate, type } = req.body;
  if (!title || !startDate) return res.status(400).json({ error: '필수 항목을 입력하세요.' });
  const result = await execute(
    'INSERT INTO schedules (author_id, title, description, start_date, end_date, type) VALUES (?,?,?,?,?,?)',
    [req.user!.id, title, description || null, startDate, endDate || startDate, type || 'event']
  );
  res.status(201).json({ id: result.insertId });
});

scheduleRouter.delete('/:id', authMiddleware, requireRole('admin', 'professor'), async (req, res) => {
  await execute('DELETE FROM schedules WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

// ===== CHECKLIST (체크리스트는 개인별 저장) =====
export const checklistRouter = Router();
checklistRouter.use(authMiddleware);

checklistRouter.get('/', async (req, res) => {
  // schedules 테이블에 user_id 컬럼으로 개인 체크리스트 저장
  const rows = await query(
    'SELECT * FROM checklists WHERE user_id=? ORDER BY created_at DESC',
    [req.user!.id]
  );
  res.json(rows);
});

checklistRouter.post('/', async (req, res) => {
  const { title, date, cat } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: '내용을 입력하세요.' });
  const result = await execute(
    'INSERT INTO checklists (user_id, title, due_date, category) VALUES (?,?,?,?)',
    [req.user!.id, title, date || null, cat || 'etc']
  );
  res.status(201).json({ id: result.insertId });
});

checklistRouter.patch('/:id/toggle', async (req, res) => {
  const item = await queryOne<any>('SELECT * FROM checklists WHERE id=? AND user_id=?', [req.params.id, req.user!.id]);
  if (!item) return res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
  await execute('UPDATE checklists SET is_done=? WHERE id=?', [item.is_done ? 0 : 1, item.id]);
  res.json({ done: !item.is_done });
});

checklistRouter.delete('/:id', async (req, res) => {
  await execute('DELETE FROM checklists WHERE id=? AND user_id=?', [req.params.id, req.user!.id]);
  res.json({ success: true });
});

// ===== ADMIN =====
export const adminRouter = Router();
adminRouter.use(authMiddleware, requireRole('admin'));

adminRouter.get('/users', async (req, res) => {
  const users = await query(
    'SELECT id, email, name, role, student_id, department, is_active, created_at FROM users ORDER BY created_at DESC'
  );
  res.json(users);
});

adminRouter.patch('/users/:id/toggle', async (req, res) => {
  const user = await queryOne<any>('SELECT id, is_active FROM users WHERE id=?', [req.params.id]);
  if (!user) return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
  await execute('UPDATE users SET is_active=? WHERE id=?', [user.is_active ? 0 : 1, user.id]);
  res.json({ isActive: !user.is_active });
});

adminRouter.delete('/users/:id', async (req, res) => {
  await execute('DELETE FROM users WHERE id=?', [req.params.id]);
  res.json({ success: true });
});

adminRouter.get('/stats', async (req, res) => {
  const usersRow = await query<any>('SELECT COUNT(*) as total, SUM(role="student") as students, SUM(role="professor") as professors FROM users');
  const postsRow = await query<any>('SELECT COUNT(*) as total FROM posts WHERE is_deleted=0');
  const logsRow  = await query<any>('SELECT COUNT(*) as total FROM login_logs WHERE success=0 AND created_at > DATE_SUB(NOW(), INTERVAL 7 DAY)');
  res.json({ users: usersRow[0], posts: postsRow[0], recentFailedLogins: logsRow[0].total });
});

adminRouter.get('/login-logs', async (req, res) => {
  const logs = await query('SELECT * FROM login_logs ORDER BY created_at DESC LIMIT 50');
  res.json(logs);
});

// ===== DASHBOARD =====
export const dashboardRouter = Router();
dashboardRouter.use(authMiddleware);

dashboardRouter.get('/', async (req, res) => {
  const notices = await query(
    `SELECT p.id, p.title, p.category, p.is_pinned, p.created_at, u.name as author_name
     FROM posts p LEFT JOIN users u ON p.author_id=u.id
     WHERE p.is_deleted=0 AND p.board_id=(SELECT id FROM boards WHERE slug='notice')
     ORDER BY p.is_pinned DESC, p.created_at DESC LIMIT 5`
  );
  const now = new Date();
  const schedules = await query(
    'SELECT * FROM schedules WHERE YEAR(start_date)=? AND MONTH(start_date)=? ORDER BY start_date',
    [now.getFullYear(), now.getMonth() + 1]
  );
  res.json({ notices, schedules });
});
