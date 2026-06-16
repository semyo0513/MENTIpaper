/**
 * 디스플레이 화면 비즈니스 로직
 */

document.addEventListener("DOMContentLoaded", () => {
  // 1. 방 정보 및 캐싱 상태
  let roomCode = null;
  let activeQuestionId = null;
  let chart = null;
  let renderedResponseIds = new Set(); // 포스트잇 고정 배치 관리를 위함
  let unsubscribeRoom = null;

  // DOM 요소 참조
  const displayQuestion = document.getElementById("display-question");
  const displayCodeBadge = document.getElementById("display-code-badge");
  const joinUrlText = document.getElementById("join-url-text");
  
  const displayEmpty = document.getElementById("display-empty");
  const displayChartSection = document.getElementById("display-chart-section");
  const displayNoteBoard = document.getElementById("display-note-board");
  
  const totalResponseCount = document.getElementById("total-response-count");
  const spotlightOverlay = document.getElementById("spotlight-overlay");
  const highlightedNoteContainer = document.getElementById("highlighted-note-container");

  // 2. 방 코드 파싱 및 접속 주소 가이드 설정
  const urlParams = new URLSearchParams(window.location.search);
  roomCode = urlParams.get("room");

  if (!roomCode) {
    displayQuestion.textContent = "방 코드가 누락되었습니다.";
    displayQuestion.style.color = "var(--color-danger)";
    return;
  }

  roomCode = roomCode.toUpperCase().trim();
  displayCodeBadge.textContent = roomCode;

  // 현재 경로 기준 참여자 화면(index.html) URL 생성하여 가이드 표시
  const origin = window.location.origin;
  const path = window.location.pathname;
  const joinUrl = origin + path.substring(0, path.lastIndexOf("/")) + "/index.html";
  
  // 가독성을 위해 프로토콜 제거한 도메인 위주 표시
  joinUrlText.textContent = joinUrl.replace(/^https?:\/\//, "");

  // 3. 실시간 DB 구독 시작
  unsubscribeRoom = window.db.subscribeRoom(roomCode, (data) => {
    onRoomUpdate(data);
  });

  // 4. 실시간 업데이트 수신
  function onRoomUpdate(data) {
    const room = data.room;
    const activeQId = room.activeQuestionId;

    // 활성 문항 변경 감지 시 초기화 작업
    if (activeQId !== activeQuestionId) {
      activeQuestionId = activeQId;
      renderedResponseIds.clear();
      displayNoteBoard.innerHTML = "";
      if (chart) {
        chart.destroy();
        chart = null;
      }
    }

    if (!activeQuestionId) {
      // 대기 모드 활성화
      showSection("empty");
      displayQuestion.textContent = "참여를 대기하고 있습니다";
      totalResponseCount.textContent = "0";
      handleSpotlight(null, {}); // 강조 해제
      return;
    }

    const question = data.questions[activeQuestionId];
    if (!question) {
      showSection("empty");
      displayQuestion.textContent = "문항을 불러오지 못했습니다";
      return;
    }

    // 질문 제목 갱신
    displayQuestion.textContent = question.text;

    // 해당 문항의 답변들만 필터링
    const responses = Object.values(data.responses || {}).filter(
      (res) => res.questionId === activeQuestionId
    );

    totalResponseCount.textContent = responses.length;

    // 질문 타입에 맞춰 렌더링 분기
    if (question.type === "choice") {
      showSection("chart");
      renderChart(question, responses);
    } else if (question.type === "text") {
      showSection("notes");
      renderStickyNotes(responses);
    }

    // 포스트잇 강조 연출 처리
    handleSpotlight(room.highlightedNoteId, data.responses || {});
  }

  // 화면 색션 토글
  function showSection(section) {
    displayEmpty.classList.add("hidden");
    displayChartSection.classList.add("hidden");
    displayNoteBoard.classList.add("hidden");

    if (section === "empty") {
      displayEmpty.classList.remove("hidden");
    } else if (section === "chart") {
      displayChartSection.classList.remove("hidden");
    } else if (section === "notes") {
      displayNoteBoard.classList.remove("hidden");
    }
  }

  // 5. 선택형: Chart.js 막대그래프 렌더링
  function renderChart(question, responses) {
    const options = question.options || [];
    
    // 데이터 집계
    const counts = {};
    options.forEach(opt => counts[opt] = 0);
    responses.forEach(res => {
      if (counts[res.value] !== undefined) {
        counts[res.value]++;
      }
    });

    const labels = options;
    const dataValues = options.map(opt => counts[opt]);

    if (!chart) {
      // 차트가 없으면 최초 생성
      const ctx = document.getElementById("result-chart").getContext("2d");
      
      // 차트 폰트 설정 커스텀
      Chart.defaults.color = "#94a3b8";
      Chart.defaults.font.family = "'Inter', 'Noto Sans KR', sans-serif";
      Chart.defaults.font.size = 18;

      chart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [{
            data: dataValues,
            backgroundColor: 'rgba(0, 180, 216, 0.6)',
            borderColor: 'rgba(0, 180, 216, 1)',
            borderWidth: 2,
            borderRadius: 8,
            hoverBackgroundColor: 'rgba(0, 180, 216, 0.8)'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false
            },
            tooltip: {
              enabled: true,
              bodyFontSize: 16
            }
          },
          scales: {
            x: {
              grid: {
                display: false
              },
              ticks: {
                font: {
                  size: 20,
                  weight: 'bold'
                },
                color: '#f8fafc'
              }
            },
            y: {
              beginAtZero: true,
              grid: {
                color: '#2e3c56'
              },
              ticks: {
                stepSize: 1,
                font: {
                  size: 16
                }
              }
            }
          }
        }
      });
    } else {
      // 차트가 이미 있으면 부드럽게 데이터만 갱신
      chart.data.labels = labels;
      chart.data.datasets[0].data = dataValues;
      chart.update();
    }
  }

  // 6. 서답형: 포스트잇 실시간 배치 렌더링
  function renderStickyNotes(responses) {
    // 1) 제거된 답변 포스트잇 정리
    const currentResponseIds = new Set(responses.map(r => r.id));
    renderedResponseIds.forEach(id => {
      if (!currentResponseIds.has(id)) {
        const noteEl = document.getElementById(`note-${id}`);
        if (noteEl) {
          noteEl.style.transform = "scale(0) rotate(720deg)";
          noteEl.style.opacity = "0";
          setTimeout(() => noteEl.remove(), 500);
        }
        renderedResponseIds.delete(id);
      }
    });

    // 2) 신규 답변 포스트잇 추가 렌더링
    responses.forEach(res => {
      if (!renderedResponseIds.has(res.id)) {
        renderedResponseIds.add(res.id);

        const note = document.createElement("div");
        note.id = `note-${res.id}`;
        note.className = "sticky-note";
        note.style.backgroundColor = res.noteColor || "#fdffb6";
        
        // 텍스트 내용 추가
        const content = document.createElement("div");
        content.textContent = res.value;
        content.style.wordBreak = "break-all";
        note.appendChild(content);

        // 랜덤 위치 및 각도 설정 (겹치거나 화면 밖 탈출을 줄이기 위함)
        const leftPercent = 5 + Math.random() * 75; // 5% ~ 80%
        const topPercent = 5 + Math.random() * 60;  // 5% ~ 65%
        const rotation = -8 + Math.random() * 16;  // -8도 ~ 8도

        note.style.left = `${leftPercent}%`;
        note.style.top = `${topPercent}%`;
        
        // 등장 효과 애니메이션
        note.style.transform = `scale(0) rotate(${rotation}deg)`;
        note.style.opacity = "0";
        displayNoteBoard.appendChild(note);

        // 브라우저 렌더링 틱 지연 후 화면 진입 연출
        requestAnimationFrame(() => {
          setTimeout(() => {
            note.style.transform = `scale(1) rotate(${rotation}deg)`;
            note.style.opacity = "1";
          }, 50);
        });
      }
    });
  }

  // 7. 포스트잇 강조(스포트라이트) 기능
  function handleSpotlight(highlightedId, allResponses) {
    if (!highlightedId || !allResponses[highlightedId]) {
      // 강조 비활성화
      spotlightOverlay.classList.remove("active");
      highlightedNoteContainer.innerHTML = "";
      return;
    }

    const targetRes = allResponses[highlightedId];
    
    // 이미 같은 포스트잇이 강조되어 있는 경우라면 리턴
    const existingHighlightedNote = highlightedNoteContainer.querySelector(".sticky-note");
    if (existingHighlightedNote && existingHighlightedNote.dataset.id === highlightedId) {
      return;
    }

    // 강조할 포스트잇 카드 새로 그리기
    highlightedNoteContainer.innerHTML = "";
    
    const spotlightNote = document.createElement("div");
    spotlightNote.className = "sticky-note";
    spotlightNote.dataset.id = highlightedId;
    spotlightNote.style.backgroundColor = targetRes.noteColor || "#fdffb6";
    spotlightNote.style.transform = "rotate(0deg)"; // 강조 팝업은 수평 정렬
    
    const content = document.createElement("div");
    content.textContent = targetRes.value;
    content.style.wordBreak = "break-all";
    content.style.fontSize = "1.2rem";
    spotlightNote.appendChild(content);

    highlightedNoteContainer.appendChild(spotlightNote);
    spotlightOverlay.classList.add("active");
  }
});
