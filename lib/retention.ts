/**
 * 분쟁 증빙을 위한 완료 의뢰 텍스트 장기 보관 정책 상수.
 *
 * - 완료·취소된 의뢰의 이미지/중복 로그를 배제하고 핵심 텍스트(의뢰 정보, 매칭 이력, 완료/취소 시각)만 경량 아카이브로 보관합니다.
 * - 건당 약 450B 수준으로 설계되어 10만 건 기준 약 45MB 내외를 유지하며 무료/저용량 저장소 한도를 방어합니다.
 */
export const JOB_ACTIVE_DAYS_BEFORE_ARCHIVE = 180; // 완료 후 180일 경과 시 경량 텍스트 아카이브로 정리
export const JOB_DISPUTE_RETENTION_YEARS = 3; // 분쟁 증빙용 기본 3년(1,095일) 장기 보관
export const JOB_LIST_PAGE_SIZE = 20;
export const JOB_ARCHIVE_SUMMARY_MAX_LEN = 300;
