/**
 * 관리자 콘솔 비즈니스 로직
 */

document.addEventListener("DOMContentLoaded", () => {
  // 1. 상태값 관리
  let currentRoomCode = localStorage.getItem("menti_admin_room") || null;
  let activeQuestionId = null;
  let highlightedNoteId = null;
  let currentRoomData = null;
  let unsubscribeRoom = null;

  // DOM 요소 참조 - 셋업 및 헤더
  const adminSetupSection = document.getElementById("admin-setup-section");
  const adminMainSection = document.getElementById("admin-main-section");
  const setupRoomCodeInput = document.getElementById("setup-room-code");
  const setupRoomTitleInput = document.getElementById("setup-room-title");
  const createRoomBtn = document.getElementById("create-room-btn");
  const setupError = document.getElementById("setup-error");
  const adminRoomStatus = document.getElementById("admin-room-status");
  const headerRoomCode = document.getElementById("header-room-code");
  const headerRoomTitle = document.getElementById("header-room-title");

  // DOM 참조 - 사이드바
  const qEditList = document.getElementById("q-edit-list");
  const qEmptyMsg = document.getElementById("q-empty-msg");
  const openAddQModalBtn = document.getElementById("open-add-q-modal-btn");

  // DOM 참조 - 진행 탭
  const activeQDetail = document.getElementById("active-q-detail");
  const activeQText = document.getElementById("active-q-text");
  const activeQTypeLabel = document.getElementById("active-q-type-label");
  const clearActiveBtn = document.getElementById("clear-active-btn");
  const liveIndicator = document.getElementById("live-indicator");
  const statResponsesCount = document.getElementById("stat-responses-count");
  const adminNotesSection = document.getElementById("admin-notes-section");
  const adminNotesGrid = document.getElementById("admin-notes-grid");

  // DOM 참조 - 바로가기 버튼들
  const openDisplayBtn = document.getElementById("open-display-btn");
  const openParticipantBtn = document.getElementById("open-participant-btn");

  // DOM 참조 - 결과 탭
  const resultsSummaryContainer = document.getElementById("results-summary-container");
  const downloadCsvBtn = document.getElementById("download-csv-btn");

  // DOM 참조 - 설정 탭
  const modeBadgeCard = document.getElementById("mode-badge-card");
  const settingsGasUrl = document.getElementById("settings-gas-url");
  const saveGasBtn = document.getElementById("save-gas-btn");
  const resetGasBtn = document.getElementById("reset-gas-btn");

  // DOM 참조 - 모달창
  const addQModal = document.getElementById("add-q-modal");
  const closeAddQModal = document.getElementById("close-add-q-modal");
  const qTypeSelect = document.getElementById("q-type-select");
  const qTextInput = document.getElementById("q-text-input");
  const qOptionsArea = document.getElementById("q-options-area");
  const qOptionsList = document.getElementById("q-options-list");
  const addOptionRowBtn = document.getElementById("add-option-row-btn");
  const submitQBtn = document.getElementById("submit-q-btn");
  const cancelQBtn = document.getElementById("cancel-q-btn");

  // 2. 초기 기동
  initAdmin();

  function initAdmin() {
    // 저장되어 있는 GAS URL 로드
    settingsGasUrl.value = window.db.getGasUrl();
    updateModeBadge();

    if (currentRoomCode) {
      // 기존 활성화 방이 있다면 로드
      loadRoomSession(currentRoomCode);
    } else {
      adminSetupSection.classList.remove("hidden");
      adminMainSection.classList.add("hidden");
    }
  }

  // 작동 모드 배지 갱신
  function updateModeBadge() {
    const cardTitle = modeBadgeCard.querySelector("h4");
    const cardText = modeBadgeCard.querySelector("p");

    if (window.db.isGasMode()) {
      modeBadgeCard.style.backgroundColor = "rgba(16, 185, 129, 0.1)";
      modeBadgeCard.style.borderColor = "var(--color-success)";
      cardTitle.textContent = "작동 모드: Google Sheets 실시간 연동 중";
      cardTitle.style.color = "var(--color-success)";
      cardText.innerHTML = "구글 스프레드시트 백엔드로 연동되어 다중 기기 실시간 참여가 가능합니다.<br>데이터가 구글 시트에 안전하게 영구 보관됩니다.";
    } else {
      modeBadgeCard.style.backgroundColor = "rgba(0, 180, 216, 0.1)";
      modeBadgeCard.style.borderColor = "var(--color-primary)";
      cardTitle.textContent = "작동 모드: 로컬 오프라인 (데모 모드)";
      cardTitle.style.color = "var(--color-primary)";
      cardText.innerHTML = "구글 시트 연동 설정이 없어 브라우저 탭 간에만 실시간 통신이 작동합니다.<br>외부 기기 실시간 소통을 하려면 스프레드시트 배포 배너의 웹앱 URL을 입력하세요.";
    }
  }

  // 3. 방 생성 및 로드
  createRoomBtn.addEventListener("click", async () => {
    const code = setupRoomCodeInput.value.toUpperCase().trim();
    const title = setupRoomTitleInput.value.trim();

    if (!code || !title) {
      showSetupError("방 코드와 방 제목을 모두 입력해 주세요.");
      return;
    }

    if (!/^[A-Z0-9]{4,8}$/.test(code)) {
      showSetupError("방 코드는 4~8자의 영문 대문자 및 숫자 조합만 가능합니다.");
      return;
    }

    setupError.classList.add("hidden");
    createRoomBtn.disabled = true;
    createRoomBtn.textContent = "개설 중...";

    try {
      await window.db.createRoom(code, title);
      loadRoomSession(code);
    } catch (e) {
      showSetupError(e.message || "방 개설 중 오류가 발생했습니다.");
      createRoomBtn.disabled = false;
      createRoomBtn.textContent = "방 개설하고 시작하기";
    }
  });

  function showSetupError(msg) {
    setupError.textContent = msg;
    setupError.classList.remove("hidden");
  }

  // 방 구독 세션 가동
  function loadRoomSession(code) {
    currentRoomCode = code;
    localStorage.setItem("menti_admin_room", code);
    
    adminSetupSection.classList.add("hidden");
    adminMainSection.classList.remove("hidden");
    adminRoomStatus.classList.remove("hidden");
    headerRoomCode.textContent = code;

    // 실시간 데이터 구독
    if (unsubscribeRoom) unsubscribeRoom();
    unsubscribeRoom = window.db.subscribeRoom(code, (data) => {
      onRoomUpdate(data);
    });
  }

  // 4. 실시간 동기화 업데이트 핸들러
  function onRoomUpdate(data) {
    currentRoomData = data;
    const room = data.room;
    headerRoomTitle.textContent = room.title;

    activeQuestionId = room.activeQuestionId;
    highlightedNoteId = room.highlightedNoteId;

    // 질문 목록 렌더링
    renderSidebarQuestions(data);

    // 활성화 질문 및 송출 제어 렌더링
    renderActiveQuestionSection(data);

    // 결과 탭 내용 렌더링
    renderResultsTab(data);
  }

  // 5. 사이드바 질문 리스트 렌더링
  function renderSidebarQuestions(data) {
    qEditList.innerHTML = "";
    const order = data.room.questionOrder || [];

    if (order.length === 0) {
      qEmptyMsg.classList.remove("hidden");
      return;
    }

    qEmptyMsg.classList.add("hidden");

    order.forEach(qId => {
      const q = data.questions[qId];
      if (!q) return;

      const li = document.createElement("li");
      li.className = "q-edit-item";
      li.draggable = true;
      li.dataset.id = qId;
      
      // 활성화 문항 시 스타일 강조
      if (qId === activeQuestionId) {
        li.style.borderColor = "var(--color-primary)";
        li.style.backgroundColor = "var(--bg-secondary)";
      }

      // 왼쪽 정보 영역
      const info = document.createElement("div");
      info.className = "q-edit-item-info";
      
      const badge = document.createElement("span");
      badge.className = `q-type-badge ${q.type === 'choice' ? 'badge-choice' : 'badge-text'}`;
      badge.textContent = q.type === 'choice' ? '선택' : '서답';

      const text = document.createElement("span");
      text.className = "q-edit-text";
      text.textContent = q.text;

      info.appendChild(badge);
      info.appendChild(text);

      // 오른쪽 제어 버튼 영역
      const actions = document.createElement("div");
      actions.style.display = "flex";
      actions.style.gap = "0.3rem";

      const showBtn = document.createElement("button");
      showBtn.className = "btn-icon btn-sm";
      showBtn.innerHTML = "👁️";
      showBtn.title = "디스플레이 송출";
      showBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        window.db.updateActiveQuestion(currentRoomCode, qId);
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "btn-icon btn-sm";
      deleteBtn.innerHTML = "🗑️";
      deleteBtn.title = "질문 삭제";
      deleteBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (confirm("질문을 삭제하시겠습니까? (관련 답변도 함께 지워집니다)")) {
          await window.db.deleteQuestion(currentRoomCode, qId);
        }
      });

      actions.appendChild(showBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(info);
      li.appendChild(actions);

      // 전체 행 클릭 시 질문 송출 활성화
      li.addEventListener("click", () => {
        window.db.updateActiveQuestion(currentRoomCode, qId);
      });

      // 드래그 앤 드롭 정렬 바인딩
      bindDragAndDropEvents(li);

      qEditList.appendChild(li);
    });
  }

  // 6. 드래그 앤 드롭 핸들러 (순서 재배치)
  let dragSrcEl = null;

  function bindDragAndDropEvents(el) {
    el.addEventListener("dragstart", (e) => {
      el.classList.add("dragging");
      dragSrcEl = el;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", el.dataset.id);
    });

    el.addEventListener("dragend", () => {
      el.classList.remove("dragging");
      
      // 변경된 드래그 순서 추출하여 업데이트 반영
      const newOrder = Array.from(qEditList.children).map(child => child.dataset.id);
      window.db.updateQuestionOrder(currentRoomCode, newOrder);
    });

    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      return false;
    });

    el.addEventListener("dragenter", (e) => {
      e.preventDefault();
      if (el !== dragSrcEl) {
        const children = Array.from(qEditList.children);
        const srcIdx = children.indexOf(dragSrcEl);
        const destIdx = children.indexOf(el);
        
        if (srcIdx < destIdx) {
          qEditList.insertBefore(dragSrcEl, el.nextSibling);
        } else {
          qEditList.insertBefore(dragSrcEl, el);
        }
      }
    });
  }

  // 7. 진행 통제 패널 렌더링
  function renderActiveQuestionSection(data) {
    if (!activeQuestionId) {
      activeQText.textContent = "활성화된 질문이 없습니다.";
      activeQTypeLabel.textContent = "왼쪽 목록에서 질문을 선택하거나 송출 버튼을 눌러주세요.";
      clearActiveBtn.classList.add("hidden");
      liveIndicator.classList.add("hidden");
      statResponsesCount.textContent = "0";
      adminNotesSection.classList.add("hidden");
      return;
    }

    const q = data.questions[activeQuestionId];
    if (!q) return;

    activeQText.textContent = q.text;
    activeQTypeLabel.textContent = `유형: ${q.type === 'choice' ? '선택형 (객관식)' : '서답형 (포스트잇 의견)'}`;
    clearActiveBtn.classList.remove("hidden");
    liveIndicator.classList.remove("hidden");

    // 활성화 질문의 응답 가져오기
    const responses = Object.values(data.responses || {}).filter(res => res.questionId === activeQuestionId);
    statResponsesCount.textContent = responses.length;

    // 질문 타입이 서답형일 때만 하이라이트 제어 그리드 노출
    if (q.type === "text") {
      adminNotesSection.classList.remove("hidden");
      adminNotesGrid.innerHTML = "";

      if (responses.length === 0) {
        const p = document.createElement("p");
        p.className = "text-muted text-center w-full";
        p.style.gridColumn = "1/-1";
        p.textContent = "아직 제출된 답변이 없습니다.";
        adminNotesGrid.appendChild(p);
      } else {
        responses.forEach(res => {
          const card = document.createElement("div");
          card.className = "admin-note-card";
          card.style.backgroundColor = res.noteColor || "#fdffb6";
          if (res.id === highlightedNoteId) {
            card.classList.add("highlighted");
          }

          const content = document.createElement("div");
          content.textContent = res.value;
          content.style.wordBreak = "break-all";
          content.style.overflow = "hidden";
          content.style.textOverflow = "ellipsis";
          card.appendChild(content);

          // 삭제 버튼 추가
          const actions = document.createElement("div");
          actions.className = "admin-note-actions";

          const deleteBtn = document.createElement("button");
          deleteBtn.className = "admin-note-btn";
          deleteBtn.title = "답변 숨기기";
          deleteBtn.innerHTML = "✕";
          deleteBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (confirm("이 답변을 목록 및 디스플레이에서 영구 가리겠습니까?")) {
              window.db.deleteResponse(currentRoomCode, res.id);
            }
          });

          actions.appendChild(deleteBtn);
          card.appendChild(actions);

          // 클릭 시 토글식 강조
          card.addEventListener("click", () => {
            const nextHighlightId = (res.id === highlightedNoteId) ? "" : res.id;
            window.db.updateHighlightedNote(currentRoomCode, nextHighlightId);
          });

          adminNotesGrid.appendChild(card);
        });
      }
    } else {
      adminNotesSection.classList.add("hidden");
    }
  }

  // 송출 중단 버튼
  clearActiveBtn.addEventListener("click", () => {
    window.db.updateActiveQuestion(currentRoomCode, "");
  });

  // 바로가기 버튼 처리
  openDisplayBtn.addEventListener("click", () => {
    if (currentRoomCode) window.open(`display.html?room=${currentRoomCode}`, "_blank");
  });
  openParticipantBtn.addEventListener("click", () => {
    if (currentRoomCode) window.open(`index.html?room=${currentRoomCode}`, "_blank");
  });

  // 8. 결과 요약 탭 렌더링
  function renderResultsTab(data) {
    resultsSummaryContainer.innerHTML = "";
    const order = data.room.questionOrder || [];

    if (order.length === 0) {
      resultsSummaryContainer.innerHTML = `<p class="text-muted text-center">등록된 질문이 없어 요약할 데이터가 없습니다.</p>`;
      return;
    }

    order.forEach((qId, idx) => {
      const q = data.questions[qId];
      if (!q) return;

      const responses = Object.values(data.responses || {}).filter(res => res.questionId === qId);

      const section = document.createElement("div");
      section.className = "card";
      
      const title = document.createElement("h3");
      title.style.fontSize = "1.1rem";
      title.style.marginBottom = "1rem";
      title.innerHTML = `Q${idx + 1}. ${q.text} <span class="q-type-badge ${q.type === 'choice' ? 'badge-choice' : 'badge-text'}" style="margin-left:0.5rem">${q.type === 'choice' ? '선택형' : '서답형'}</span> (총 ${responses.length}명 참여)`;
      section.appendChild(title);

      if (q.type === "choice") {
        const table = document.createElement("table");
        table.className = "admin-table";
        table.innerHTML = `
          <thead>
            <tr>
              <th>선택지</th>
              <th style="width: 120px; text-align: right;">득표수</th>
            </tr>
          </thead>
          <tbody>
          </tbody>
        `;
        const tbody = table.querySelector("tbody");
        
        // 득표 집계
        const counts = {};
        q.options.forEach(opt => counts[opt] = 0);
        responses.forEach(res => {
          if (counts[res.value] !== undefined) counts[res.value]++;
        });

        q.options.forEach(opt => {
          const tr = document.createElement("tr");
          tr.innerHTML = `
            <td>${opt}</td>
            <td style="text-align: right; font-weight:700;">${counts[opt]}표</td>
          `;
          tbody.appendChild(tr);
        });

        section.appendChild(table);
      } else if (q.type === "text") {
        if (responses.length === 0) {
          section.innerHTML += `<p class="text-muted" style="font-size:0.9rem;">의견이 아직 제출되지 않았습니다.</p>`;
        } else {
          const list = document.createElement("ul");
          list.style.paddingLeft = "1.25rem";
          list.style.display = "flex";
          list.style.flexDirection = "column";
          list.style.gap = "0.4rem";
          list.style.fontSize = "0.95rem";
          
          responses.forEach(res => {
            const li = document.createElement("li");
            li.textContent = res.value;
            list.appendChild(li);
          });
          section.appendChild(list);
        }
      }

      resultsSummaryContainer.appendChild(section);
    });
  }

  // 9. CSV 데이터 내보내기 구현
  downloadCsvBtn.addEventListener("click", () => {
    if (!currentRoomData) return;
    const data = currentRoomData;
    const order = data.room.questionOrder || [];

    if (order.length === 0) {
      alert("출력할 질문이 없습니다.");
      return;
    }

    // CSV 파일 헤더 정의
    let csvContent = "\uFEFF"; // 한글 깨짐을 방지하는 BOM 헤더 추가
    csvContent += "질문 번호,질문 내용,문항 유형,답변 내용,제출자식별ID,제출일자\r\n";

    order.forEach((qId, idx) => {
      const q = data.questions[qId];
      if (!q) return;

      const responses = Object.values(data.responses || {}).filter(res => res.questionId === qId);

      if (responses.length === 0) {
        // 답변이 없는 질문 정보라도 1행 출력
        const escapedQText = escapeCsvValue(q.text);
        csvContent += `Q${idx + 1},${escapedQText},${q.type === 'choice' ? '객관식' : '주관식'},(제출된 답변 없음),,\r\n`;
      } else {
        responses.forEach(res => {
          const escapedQText = escapeCsvValue(q.text);
          const escapedVal = escapeCsvValue(res.value);
          const dateStr = new Date(res.submittedAt).toLocaleString();
          
          csvContent += `Q${idx + 1},${escapedQText},${q.type === 'choice' ? '객관식' : '주관식'},${escapedVal},${res.clientId},${dateStr}\r\n`;
        });
      }
    });

    // 파일 다운로드 브라우저 연출
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const filename = `mentimeter_${currentRoomCode}_results.csv`;

    if (navigator.msSaveBlob) { // IE 10+
      navigator.msSaveBlob(blob, filename);
    } else {
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", filename);
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  });

  // CSV 전용 컴포마 이스케이프 헬퍼
  function escapeCsvValue(val) {
    if (!val) return "";
    let str = String(val);
    // 내부에 따옴표가 있을 시 더블 이스케이프 및 컴포마/줄바꿈 포함 시 감싸줌
    if (str.includes(",") || str.includes("\n") || str.includes("\r") || str.includes('"')) {
      str = str.replace(/"/g, '""');
      return `"${str}"`;
    }
    return str;
  }

  // 10. 탭 전환 처리
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));

      btn.classList.add("active");
      const targetTabId = btn.dataset.tab;
      document.getElementById(targetTabId).classList.add("active");
    });
  });

  // 11. 백엔드 설정 조작
  saveGasBtn.addEventListener("click", () => {
    const url = settingsGasUrl.value.trim();
    if (!url) {
      alert("배포된 구글 앱스 스크립트 웹앱 URL을 입력해 주세요.");
      return;
    }
    if (!url.startsWith("https://script.google.com/")) {
      alert("올바르지 않은 Apps Script 주소 형식입니다. https://script.google.com/ 로 시작하는 주소여야 합니다.");
      return;
    }

    window.db.setGasUrl(url);
    updateModeBadge();
    alert("구글 시트 연동 정보가 정상 저장되었습니다. 새로고침 시 즉시 동기화가 활성화됩니다.");
    
    // 세션 유지 상태로 리셋
    if (currentRoomCode) {
      loadRoomSession(currentRoomCode);
    }
  });

  resetGasBtn.addEventListener("click", () => {
    if (confirm("스프레드시트 연동을 초기화하고 로컬 모드로 돌아가시겠습니까?")) {
      window.db.setGasUrl("");
      settingsGasUrl.value = "";
      updateModeBadge();
      alert("초기화 완료되었습니다. 로컬 오프라인 모드로 자동 작동합니다.");
      if (currentRoomCode) {
        loadRoomSession(currentRoomCode);
      }
    }
  });

  // 12. 질문 추가 모달 제어
  openAddQModalBtn.addEventListener("click", () => {
    addQModal.classList.add("active");
    // 초기화
    qTextInput.value = "";
    qTypeSelect.value = "choice";
    qOptionsList.innerHTML = "";
    qOptionsArea.classList.remove("hidden");
    
    // 객관식 선택지 기본 2행 추가
    addOptionRow();
    addOptionRow();
  });

  closeAddQModal.addEventListener("click", () => addQModal.classList.remove("active"));
  cancelQBtn.addEventListener("click", () => addQModal.classList.remove("active"));

  qTypeSelect.addEventListener("change", (e) => {
    if (e.target.value === "choice") {
      qOptionsArea.classList.remove("hidden");
    } else {
      qOptionsArea.classList.add("hidden");
    }
  });

  addOptionRowBtn.addEventListener("click", () => addOptionRow());

  function addOptionRow() {
    const row = document.createElement("div");
    row.className = "form-option-row";
    
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = `옵션 ${qOptionsList.children.length + 1}`;
    input.required = true;

    const delBtn = document.createElement("button");
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.innerHTML = "✕";
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      row.remove();
      // placeholder 번호 정리
      Array.from(qOptionsList.children).forEach((child, i) => {
        child.querySelector("input").placeholder = `옵션 ${i + 1}`;
      });
    });

    row.appendChild(input);
    row.appendChild(delBtn);
    qOptionsList.appendChild(row);
  }

  // 모달 안 질문 생성 제출
  submitQBtn.addEventListener("click", async () => {
    const text = qTextInput.value.trim();
    const type = qTypeSelect.value;

    if (!text) {
      alert("질문 내용을 입력하세요.");
      return;
    }

    const questionId = "q_" + Math.random().toString(36).substring(2, 11);
    const question = {
      questionId: questionId,
      type: type,
      text: text
    };

    if (type === "choice") {
      const optInputs = qOptionsList.querySelectorAll("input");
      const options = Array.from(optInputs).map(inp => inp.value.trim()).filter(Boolean);
      
      if (options.length < 2) {
        alert("선택지는 최소 2개 이상 입력하셔야 합니다.");
        return;
      }
      question.options = options;
    }

    submitQBtn.disabled = true;
    submitQBtn.textContent = "추가 중...";

    try {
      await window.db.addQuestion(currentRoomCode, question);
      addQModal.classList.remove("active");
    } catch (e) {
      alert("질문 추가에 실패하였습니다: " + e.message);
    } finally {
      submitQBtn.disabled = false;
      submitQBtn.textContent = "추가하기";
    }
  });
});
