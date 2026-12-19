/**
 * 관리자 설정 화면(/admin/settings) 메뉴 목록.
 * 관리자 전용 설정·관리 기능을 추가할 때 이 배열에 항목만 추가하면 화면에 노출됩니다.
 * 각 대상 페이지는 자체적으로 is_admin 권한을 다시 검증해야 합니다.
 */
export type AdminMenuItem = {
  href: string;
  title: string;
  description: string;
  tone?: "default" | "danger";
};

export type AdminMenuGroup = {
  title: string;
  items: AdminMenuItem[];
};

export const ADMIN_MENU_GROUPS: AdminMenuGroup[] = [
  {
    title: "의뢰 관리",
    items: [
      {
        href: "/admin/jobs",
        title: "의뢰 관리 · 영구삭제",
        description: "요청중·진행중·작업완료 의뢰를 모두 조회하고 중복·허위 의뢰를 영구삭제합니다.",
        tone: "danger",
      },
    ],
  },
  {
    title: "회원 · 광고",
    items: [
      {
        href: "/admin/messages",
        title: "관리자 쪽지 · 건의 게시판",
        description: "회원의 건의·제안·이용문의를 한 줄 게시판으로 확인·답장하고, 특정 승인 회원 개별 쪽지 및 승인 회원 전체 공지 쪽지를 발송합니다.",
      },
      {
        href: "/admin",
        title: "가입 승인 · 광고 권한",
        description: "가입 신청 승인·거절, 일반회원 광고 권한(1~6개월) 부여, 보조 텍스트 배너를 관리합니다.",
      },
      {
        href: "/admin/reports",
        title: "불량회원 신고",
        description: "회원이 접수한 사업자번호·업체명·신고 사유를 확인하고 처리 상태를 바꿉니다.",
      },
      {
        href: "/admin/news",
        title: "POS 소식",
        description: "홈 헤더와 배너 사이 한 줄 티커에 올라갈 뉴스·이슈를 등록하고 순서와 노출을 바꿉니다.",
      },
      {
        href: "/ads/manage",
        title: "슬라이드 광고 관리",
        description: "홈 상단 슬라이드 광고와 랜딩페이지를 등록·편집합니다.",
      },
    ],
  },
];
