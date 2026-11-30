/*
 * 설정. 기본값은 서버 없이 동작하는 규칙 기반 챗봇입니다.
 *
 * llmEndpoint 에 본인이 만든 서버 주소(예: Cloudflare Worker)를 넣으면,
 * 챗봇에 자유롭게 입력한 질문이 그 주소로 POST 됩니다.
 *   요청 본문: { question: string, evaluation: {...평가 요약...} }
 *   응답 본문: { answer: string }
 * API 키는 절대 이 파일(공개 저장소)에 넣지 말고 서버 쪽에 보관하세요.
 * 비워두면 규칙 기반 답변만 사용합니다.
 */
window.PB_CONFIG = {
  llmEndpoint: ''
};
