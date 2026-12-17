# 모듈 계약
- oceanApi → Snapshot {saved, rows} → field(snapshot). 실제 응답 좌표를 정렬해 중복 평균, 결측 보완 후 동·북 성분으로 시공간 보간한다.
- 지도와 worker는 같은 국소 미터 좌표 Point [east,north]를 공유한다. MapLibre 투영을 통해 Canvas에 입자와 경로를 그린다. GeoJSON 육지에서 충돌 검사를 수행한다.
- 설정 {start,end,hour,weight}와 자료를 Worker에 전달한다. 고정 출항 해류장, 공통 step → 위치·거리·시간·에너지·노출. 40×40 Q 표와 그래프는 동일 행동 전이를 사용한다. 연속 좌표로 정책을 실행한다.
- Worker → 진행률 → 항로·학습 이력 → 별도 실험 Worker에 학습된 Q 표와 계획 경로 전달 → 합성 오차 평가. 평가 데이터는 물리 적분에만 사용한다.. 설정 변경 시 이전 Worker 종료. React는 선택 항로의 시간에 따라 재생한다.
- CSS 변수와 Asta Sans, 무채색 해도, 활성 경로와 조작부에 파랑을 사용한다.