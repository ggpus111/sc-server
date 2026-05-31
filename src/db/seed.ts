import bcrypt from 'bcryptjs';
import { query } from './index';
import dotenv from 'dotenv';
dotenv.config();

async function seed() {
  const hash = (pw: string) => bcrypt.hash(pw, 10);

  // Users
  await query(`INSERT IGNORE INTO users (email, password_hash, name, role, student_id) VALUES
    ('admin@sc.ac.kr', ?, '관리자', 'admin', NULL),
    ('prof.kim@sc.ac.kr', ?, '김스마트', 'professor', NULL),
    ('prof.lee@sc.ac.kr', ?, '이콘텐츠', 'professor', NULL),
    ('2023145030@sc.ac.kr', ?, '박다현', 'student', '2023145030'),
    ('2023145031@sc.ac.kr', ?, '이나윤', 'student', '2023145031'),
    ('2023145032@sc.ac.kr', ?, '홍길동', 'student', '2023145032')`,
    [
      await hash('admin1234!'), await hash('prof1234!'), await hash('prof1234!'),
      await hash('student1234!'), await hash('student1234!'), await hash('student1234!')
    ]
  );

  // Boards
  await query(`INSERT IGNORE INTO boards (slug, name, description, min_write_role, sort_order) VALUES
    ('notice', '공지사항', '학과 공지사항', 'professor', 1),
    ('schedule', '학사일정', '학사 일정 및 행사 안내', 'professor', 2),
    ('assignment', '과제 안내', '과제 및 제출 안내', 'professor', 3),
    ('free', '자유게시판', '자유롭게 소통해요', 'student', 4)`
  );

  // Get board ids
  const boards = await query('SELECT id, slug FROM boards');
  const bid = (slug: string) => boards.find((b: any) => b.slug === slug)?.id;

  // Get user ids
  const users = await query('SELECT id, role FROM users');
  const adminId = users.find((u: any) => u.role === 'admin')?.id;
  const profId = users.find((u: any) => u.role === 'professor')?.id;

  // Posts
  await query(`INSERT IGNORE INTO posts (board_id, author_id, title, content, category, is_pinned) VALUES
    (?, ?, '2026년도 1학기 수강신청 안내', '2026년도 1학기 수강신청 일정을 안내드립니다.\n\n■ 수강신청 기간: 2026년 6월 1일 ~ 6월 7일\n■ 수강신청 방법: 학생포털 → 수강신청 메뉴\n\n문의사항은 학과 사무실로 연락 주세요.', 'notice', TRUE),
    (?, ?, '기말고사 일정 공지 (긴급)', '2026년 1학기 기말고사 일정을 안내드립니다.\n\n■ 기간: 2026년 6월 15일 ~ 6월 21일\n■ 시험 범위: 각 교과목 교수 공지 참조\n\n시험 기간 중 부정행위 적발 시 해당 과목 0점 처리됩니다.', 'urgent', TRUE),
    (?, ?, 'AI 플랫폼 업데이트 안내', '스마트콘텐츠학과 AI 플랫폼이 업데이트되었습니다.\n\n■ 주요 변경사항\n- AI 챗봇 응답 속도 개선\n- UI/UX 전면 개편\n- 게시판 기능 강화', 'system', FALSE),
    (?, ?, '[과제] React 컴포넌트 설계 제출 안내', 'React를 이용한 컴포넌트 설계 과제 제출 안내입니다.\n\n■ 제출 마감: 2026년 6월 10일 23:59\n■ 제출 방법: 플랫폼 과제 메뉴에서 업로드\n■ 평가 기준: 코드 품질, 컴포넌트 재사용성, TypeScript 적용 여부', 'general', FALSE)`,
    [bid('notice'), adminId, bid('notice'), adminId, bid('notice'), adminId, bid('assignment'), profId]
  );

  // Schedules
  await query(`INSERT IGNORE INTO schedules (author_id, title, description, start_date, end_date, type) VALUES
    (?, '기말고사', '2026년 1학기 기말고사', '2026-06-15', '2026-06-21', 'exam'),
    (?, '수강신청', '2026년 2학기 수강신청', '2026-06-01', '2026-06-07', 'event'),
    (?, 'React 과제 마감', 'React 컴포넌트 설계 과제 마감', '2026-06-10', '2026-06-10', 'assignment'),
    (?, '여름방학 시작', '2026년 여름방학', '2026-07-15', '2026-08-31', 'holiday')`,
    [adminId, adminId, profId, adminId]
  );

  console.log('✅ 시드 데이터 삽입 완료');
  console.log('📋 테스트 계정:');
  console.log('  관리자: admin@sc.ac.kr / admin1234!');
  console.log('  교수:   prof.kim@sc.ac.kr / prof1234!');
  console.log('  학생:   2023145030@sc.ac.kr / student1234!');
  process.exit(0);
}

seed().catch(e => { console.error(e); process.exit(1); });
