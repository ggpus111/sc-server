import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { query, queryOne, execute } from '../db';
import { authMiddleware } from '../middleware/auth';

const router = Router();

const registerSchema = z.object({
  email: z.string().email('올바른 이메일을 입력하세요.'),
  password: z.string().min(8, '비밀번호는 8자 이상이어야 합니다.').regex(/^(?=.*[a-zA-Z])(?=.*\d)/, '영문+숫자를 포함해야 합니다.'),
  name: z.string().min(2, '이름은 2자 이상이어야 합니다.'),
  role: z.enum(['student', 'professor']),
  studentId: z.string().optional(),
  adminCode: z.string().optional(),
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const body = registerSchema.parse(req.body);

    // 관리자 계정 중복 확인
    if (body.role === 'professor') {
      // professor는 자유 가입
    }

    const exists = await queryOne('SELECT id FROM users WHERE email = ?', [body.email]);
    if (exists) return res.status(409).json({ error: '이미 사용 중인 이메일입니다.' });

    const hash = await bcrypt.hash(body.password, 10);
    const [result]: any = await query(
      'INSERT INTO users (email, password_hash, name, role, student_id) VALUES (?,?,?,?,?)',
      [body.email, hash, body.name, body.role, body.studentId || null]
    );

    const user = await queryOne('SELECT id, email, name, role, student_id, department, created_at FROM users WHERE id = ?', [result.insertId]);
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role }, process.env.JWT_SECRET || 'secret', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    res.json({ user, token });
  } catch (e: any) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors[0].message });
    res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const ip = req.ip;
  try {
    const user = await queryOne<any>('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      await query('INSERT INTO login_logs (email, ip, success, fail_reason) VALUES (?,?,?,?)', [email, ip, false, '존재하지 않는 이메일']);
      return res.status(401).json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    }
    if (!user.is_active) return res.status(403).json({ error: '비활성화된 계정입니다.' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await query('INSERT INTO login_logs (email, ip, success, fail_reason) VALUES (?,?,?,?)', [email, ip, false, '비밀번호 불일치']);
      return res.status(401).json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    }

    await query('INSERT INTO login_logs (email, ip, success) VALUES (?,?,?)', [email, ip, true]);
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role }, process.env.JWT_SECRET || 'secret', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    const { password_hash, ...safe } = user;
    res.json({ user: safe, token });
  } catch {
    res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  }
});

// GET /api/auth/me
router.get('/me', authMiddleware, async (req, res) => {
  const user = await queryOne('SELECT id, email, name, role, student_id, department, bio, avatar_url, created_at FROM users WHERE id = ?', [req.user!.id]);
  res.json(user);
});

// PATCH /api/auth/profile
router.patch('/profile', authMiddleware, async (req, res) => {
  const { name, bio } = req.body;
  await query('UPDATE users SET name=?, bio=? WHERE id=?', [name, bio, req.user!.id]);
  const user = await queryOne('SELECT id, email, name, role, student_id, department, bio, avatar_url FROM users WHERE id = ?', [req.user!.id]);
  res.json(user);
});

// PATCH /api/auth/password
router.patch('/password', authMiddleware, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await queryOne<any>('SELECT password_hash FROM users WHERE id = ?', [req.user!.id]);
  if (!await bcrypt.compare(currentPassword, user.password_hash))
    return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다.' });
  if (!newPassword || newPassword.length < 8)
    return res.status(400).json({ error: '새 비밀번호는 8자 이상이어야 합니다.' });
  const hash = await bcrypt.hash(newPassword, 10);
  await query('UPDATE users SET password_hash=? WHERE id=?', [hash, req.user!.id]);
  res.json({ success: true });
});

export default router;

// GET /api/auth/find-id?name=홍길동
router.get('/find-id', async (req, res) => {
  const { name } = req.query as any;
  if (!name) return res.status(400).json({ error: '이름을 입력하세요.' });
  const user = await queryOne<any>('SELECT email FROM users WHERE name=? AND is_active=1', [name]);
  if (!user) return res.status(404).json({ error: '해당 이름으로 등록된 계정이 없습니다.' });
  // 이메일 일부 마스킹 (예: ho***@sc.ac.kr)
  const [local, domain] = user.email.split('@');
  const masked = local.slice(0,2) + '***@' + domain;
  res.json({ email: masked });
});

// GET /api/auth/check-email?email=...
router.get('/check-email', async (req, res) => {
  const { email } = req.query as any;
  if (!email) return res.status(400).json({ error: '이메일을 입력하세요.' });
  const user = await queryOne('SELECT id FROM users WHERE email=? AND is_active=1', [email]);
  if (!user) return res.status(404).json({ error: '등록되지 않은 이메일입니다.' });
  res.json({ success: true });
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { email, newPassword } = req.body;
  if (!email || !newPassword) return res.status(400).json({ error: '이메일과 새 비밀번호를 입력하세요.' });
  if (newPassword.length < 8) return res.status(400).json({ error: '비밀번호는 8자 이상이어야 합니다.' });
  const user = await queryOne('SELECT id FROM users WHERE email=? AND is_active=1', [email]);
  if (!user) return res.status(404).json({ error: '등록되지 않은 이메일입니다.' });
  const hash = await bcrypt.hash(newPassword, 10);
  await execute('UPDATE users SET password_hash=? WHERE email=?', [hash, email]);
  res.json({ success: true });
});
