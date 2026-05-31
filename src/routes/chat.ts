import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { query } from '../db';

const router = Router();

// Gemini API 호출
async function callGemini(messages: {role:string;content:string}[], userMessage: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return `안녕하세요! 현재 AI 튜터가 데모 모드로 실행 중입니다.\n\n질문하신 내용: **"${userMessage}"**\n\nGEMINI_API_KEY를 .env에 설정하면 실제 AI 답변을 받을 수 있어요!`;
  }

  const SYSTEM = `당신은 평택대학교 스마트콘텐츠학과 전용 AI 튜터입니다.
학생들의 학습을 친절하고 전문적으로 도와주세요.
담당 분야: 웹 개발(React, TypeScript, Node.js), 데이터베이스(MySQL), AI/머신러닝 기초, 콘텐츠 기획
항상 한국어로 답변하고, 마크다운 형식을 사용해주세요.`;

  const history = messages.slice(-8).map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM }] },
        contents: [...history, { role: 'user', parts: [{ text: userMessage }] }],
        generationConfig: { maxOutputTokens: 1000, temperature: 0.7 },
      }),
    }
  );
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '응답을 받지 못했습니다.';
}

// 채팅 기록 조회
router.get('/history', authMiddleware, async (req, res) => {
  try {
    let session: any = await query(
      'SELECT id FROM chat_sessions WHERE user_id=? ORDER BY updated_at DESC LIMIT 1',
      [req.user!.id]
    );
    if (!session.length) return res.json([]);
    const messages = await query(
      'SELECT role, content, created_at FROM chat_messages WHERE session_id=? ORDER BY created_at ASC LIMIT 50',
      [session[0].id]
    );
    res.json(messages);
  } catch { res.json([]); }
});

// 메시지 전송
router.post('/send', authMiddleware, async (req, res) => {
  const { message } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: '메시지를 입력하세요.' });

  try {
    // 세션 가져오거나 생성
    let sessions: any = await query(
      'SELECT id FROM chat_sessions WHERE user_id=? ORDER BY updated_at DESC LIMIT 1',
      [req.user!.id]
    );
    let sessionId: number;
    if (!sessions.length) {
      const [r]: any = await query(
        'INSERT INTO chat_sessions (user_id, title) VALUES (?,?)',
        [req.user!.id, message.slice(0, 30)]
      );
      sessionId = r.insertId;
    } else {
      sessionId = sessions[0].id;
    }

    // 이전 대화 기록
    const history: any = await query(
      'SELECT role, content FROM chat_messages WHERE session_id=? ORDER BY created_at DESC LIMIT 10',
      [sessionId]
    );
    const prevMessages = history.reverse();

    // 사용자 메시지 저장
    await query('INSERT INTO chat_messages (session_id, role, content) VALUES (?,?,?)',
      [sessionId, 'user', message]);

    // AI 호출
    const aiResponse = await callGemini(prevMessages, message);

    // AI 응답 저장
    await query('INSERT INTO chat_messages (session_id, role, content) VALUES (?,?,?)',
      [sessionId, 'assistant', aiResponse]);

    await query('UPDATE chat_sessions SET updated_at=NOW() WHERE id=?', [sessionId]);

    res.json({ response: aiResponse });
  } catch (err) {
    console.error('Chat error:', err);
    res.json({ response: '일시적인 오류가 발생했습니다. 다시 시도해주세요.' });
  }
});

// 기록 삭제
router.delete('/history', authMiddleware, async (req, res) => {
  const sessions: any = await query('SELECT id FROM chat_sessions WHERE user_id=?', [req.user!.id]);
  for (const s of sessions) {
    await query('DELETE FROM chat_messages WHERE session_id=?', [s.id]);
  }
  await query('DELETE FROM chat_sessions WHERE user_id=?', [req.user!.id]);
  res.json({ success: true });
});

export default router;
