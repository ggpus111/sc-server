# 스마트콘텐츠 AI 플랫폼 — 백엔드

## 실행 순서

### 1. 패키지 설치
```bash
npm install
```

### 2. 환경변수 설정
```bash
# .env.example 을 .env 로 복사
copy .env.example .env
```
`.env` 파일 열어서 `DB_PASSWORD` 에 MySQL 비밀번호 입력

### 3. DB 테이블 생성
```bash
npm run migrate
```

### 4. 테스트 데이터 삽입
```bash
npm run seed
```

### 5. 서버 실행
```bash
npm run dev
```
→ http://localhost:4000

## 테스트 계정
| 역할 | 이메일 | 비밀번호 |
|------|--------|---------|
| 관리자 | admin@sc.ac.kr | admin1234! |
| 교수 | prof.kim@sc.ac.kr | prof1234! |
| 학생 | 2023145030@sc.ac.kr | student1234! |
