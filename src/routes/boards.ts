import { Router } from 'express';
import { query, queryOne, execute } from '../db';
import { authMiddleware, optionalAuth, requireRole } from '../middleware/auth';

const router = Router();

// GET /api/boards/:slug/posts
router.get('/:slug/posts', optionalAuth, async (req, res) => {
  const { slug } = req.params;
  const { page = '1', limit = '15', category, search } = req.query as any;
  const offset = (Number(page) - 1) * Number(limit);

  const board = await queryOne<any>('SELECT * FROM boards WHERE slug=? AND is_active=1', [slug]);
  if (!board) return res.status(404).json({ error: '게시판을 찾을 수 없습니다.' });

  let where = 'p.board_id=? AND p.is_deleted=0';
  const params: any[] = [board.id];
  if (category) { where += ' AND p.category=?'; params.push(category); }
  if (search) { where += ' AND (p.title LIKE ? OR p.content LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }

  const posts = await query(
    `SELECT p.id, p.title, p.category, p.is_pinned, p.view_count, p.allow_comments,
            p.created_at, p.updated_at, u.name as author_name, u.role as author_role,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id AND c.is_deleted=0) as comment_count
     FROM posts p LEFT JOIN users u ON p.author_id=u.id
     WHERE ${where}
     ORDER BY p.is_pinned DESC, p.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, Number(limit), offset]
  );

  const countRows = await query<any>(`SELECT COUNT(*) as total FROM posts p WHERE ${where}`, params);
  const total = countRows[0]?.total || 0;

  res.json({ posts, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
});

// GET /api/boards/:slug/posts/:id
router.get('/:slug/posts/:id', optionalAuth, async (req, res) => {
  const { id } = req.params;
  await execute('UPDATE posts SET view_count=view_count+1 WHERE id=?', [id]);
  const post = await queryOne<any>(
    `SELECT p.*, u.name as author_name, u.role as author_role
     FROM posts p LEFT JOIN users u ON p.author_id=u.id
     WHERE p.id=? AND p.is_deleted=0`, [id]
  );
  if (!post) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });

  const comments = await query(
    `SELECT c.*, u.name as author_name, u.role as author_role
     FROM comments c LEFT JOIN users u ON c.author_id=u.id
     WHERE c.post_id=? AND c.is_deleted=0 ORDER BY c.created_at`,
    [id]
  );
  res.json({ ...post, comments });
});

// POST /api/boards/:slug/posts
router.post('/:slug/posts', authMiddleware, async (req, res) => {
  const { slug } = req.params;
  const board = await queryOne<any>('SELECT * FROM boards WHERE slug=? AND is_active=1', [slug]);
  if (!board) return res.status(404).json({ error: '게시판을 찾을 수 없습니다.' });

  const roleOrder: Record<string, number> = { student: 0, external: 0, professor: 1, admin: 2 };
  const userLevel = roleOrder[req.user!.role] ?? 0;
  const minLevel = roleOrder[board.min_write_role] ?? 1;
  if (userLevel < minLevel) return res.status(403).json({ error: '작성 권한이 없습니다.' });

  const { title, content, category = 'general', allowComments = true, isPinned = false } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: '제목을 입력하세요.' });
  if (!content?.trim()) return res.status(400).json({ error: '내용을 입력하세요.' });

  const pinned = isPinned && ['admin', 'professor'].includes(req.user!.role) ? 1 : 0;

  const result = await execute(
    'INSERT INTO posts (board_id, author_id, title, content, category, is_pinned, allow_comments) VALUES (?,?,?,?,?,?,?)',
    [board.id, req.user!.id, title, content, category, pinned, allowComments ? 1 : 0]
  );
  res.status(201).json({ id: result.insertId });
});

// PATCH /api/boards/:slug/posts/:id
router.patch('/:slug/posts/:id', authMiddleware, async (req, res) => {
  const post = await queryOne<any>('SELECT * FROM posts WHERE id=? AND is_deleted=0', [req.params.id]);
  if (!post) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
  if (post.author_id !== req.user!.id && req.user!.role !== 'admin')
    return res.status(403).json({ error: '수정 권한이 없습니다.' });

  const { title, content, category, isPinned, allowComments } = req.body;
  await execute(
    'UPDATE posts SET title=?, content=?, category=?, is_pinned=?, allow_comments=? WHERE id=?',
    [title ?? post.title, content ?? post.content, category ?? post.category,
     isPinned !== undefined ? (isPinned ? 1 : 0) : post.is_pinned,
     allowComments !== undefined ? (allowComments ? 1 : 0) : post.allow_comments,
     post.id]
  );
  res.json({ success: true });
});

// DELETE /api/boards/:slug/posts/:id
router.delete('/:slug/posts/:id', authMiddleware, async (req, res) => {
  const post = await queryOne<any>('SELECT * FROM posts WHERE id=? AND is_deleted=0', [req.params.id]);
  if (!post) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
  if (post.author_id !== req.user!.id && req.user!.role !== 'admin')
    return res.status(403).json({ error: '삭제 권한이 없습니다.' });
  await execute('UPDATE posts SET is_deleted=1 WHERE id=?', [post.id]);
  res.json({ success: true });
});

// POST /api/boards/:slug/posts/:id/comments
router.post('/:slug/posts/:id/comments', authMiddleware, async (req, res) => {
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: '댓글 내용을 입력하세요.' });
  const post = await queryOne<any>('SELECT * FROM posts WHERE id=? AND is_deleted=0', [req.params.id]);
  if (!post) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });
  if (!post.allow_comments) return res.status(403).json({ error: '댓글이 비활성화된 게시글입니다.' });
  const result = await execute(
    'INSERT INTO comments (post_id, author_id, content) VALUES (?,?,?)',
    [post.id, req.user!.id, content]
  );
  res.status(201).json({ id: result.insertId });
});

// DELETE /api/boards/:slug/posts/:postId/comments/:commentId
router.delete('/:slug/posts/:postId/comments/:commentId', authMiddleware, async (req, res) => {
  const comment = await queryOne<any>('SELECT * FROM comments WHERE id=? AND is_deleted=0', [req.params.commentId]);
  if (!comment) return res.status(404).json({ error: '댓글을 찾을 수 없습니다.' });
  if (comment.author_id !== req.user!.id && req.user!.role !== 'admin')
    return res.status(403).json({ error: '삭제 권한이 없습니다.' });
  await execute('UPDATE comments SET is_deleted=1 WHERE id=?', [comment.id]);
  res.json({ success: true });
});

export default router;
