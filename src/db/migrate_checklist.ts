import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

async function migrate() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'sc_platform',
  });

  console.log('📦 checklists 테이블 추가 중...');

  await conn.query(`
    CREATE TABLE IF NOT EXISTS checklists (
      id INT PRIMARY KEY AUTO_INCREMENT,
      user_id INT NOT NULL,
      title VARCHAR(255) NOT NULL,
      due_date DATE,
      category VARCHAR(30) DEFAULT 'etc',
      is_done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await conn.query(`
    INSERT IGNORE INTO boards (slug, name, min_write_role, min_read_role, sort_order) VALUES
    ('notice', '공지사항', 'professor', 'student', 1),
    ('free',   '자유게시판', 'student', 'student', 2)
  `);

  await conn.end();
  console.log('✅ 완료!');
}

migrate().catch(e => { console.error('❌ 실패:', e); process.exit(1); });
