/**
 * 참여자 화면 비즈니스 로직
 */

document.addEventListener("DOMContentLoaded", () => {
  // 1. 상태 및 식별자 초기화
  let clientId = localStorage.getItem("menti_client_id");
  if (!clientId) {
    clientId = "client_" + Math.random().toString(36).substring(2, 11);
    localStorage.setItem("menti_client_id", clientId);
  }

  let currentRoomCode = null;
  let currentQuestion = null;
  let unsubscribeRoom = null;

  // 포스트잇 색상 리스트
  const noteColors = ["#ffadad", "#fdffb6", "#caffbf", "#9bf6ff", "#ffc6ff"];
  let selectedColor = noteColors[Math.floor(Math.random() * noteColors.length)];

  // DOM 요소 참조
  const joinSection = document.getElementById("join-section");
  const joinRoomCodeInput = document.getElementById("join-room-code");
  const joinBtn = document.getElementById("join-btn");
  const joinError = document.getElementById("join-error");

  const participantSection = document.getElementById("participant-section");
  const roomTitle = document.getElementById("room-title");
  const roomCodeBadge = document.getElementById("room-code-badge");

  const stateWaiting = document.getElementById("state-waiting");
  const stateQuestion = document.getElementById("state-question");
  const stateSubmitted = document.getElementById("state-submitted");

  const questionText = document.getElementById("question-text");
  const choiceContainer = document.getElementById("choice-container");
  const textContainer = document.getElementById("text-container");
  const textResponse = document.getElementById("text-response");
  const textCharCount = document.getElementById("text-char-count");
  const colorPicker = document.getElementById("color-picker");
  const submitTextBtn = document.getElementById("submit-text-btn");

  // 2. 이벤트 바인딩
  joinBtn.addEventListener("click", () => handleJoin());
  joinRoomCodeInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handleJoin();
  });

  textResponse.addEventListener("input", (e) => {
    const len = e.target.value.length;
    textCharCount.textContent = `${len}/80`;
  });

  submitTextBtn.addEventListener("click", () => submitTextAnswer());

  // URL 파라미터에 방 코드가 있는지 자동 감지 (?room=CODE)
  const urlParams = new URLSearchParams(window.location.search);
  const roomParam = urlParams.get("room");
  if (roomParam) {
    joinRoomCodeInput.value = roomParam;
    handleJoin();
  }

  // 3. 방 입장 로직
  async function handleJoin() {
    const rawCode = joinRoomCodeInput.value;
    if (!rawCode) {
      showJoinError("방 코드를 입력해 주세요.");
      return;
    }

    const code = rawCode.toUpperCase().trim();
    joinError.classList.add("hidden");
    joinBtn.disabled = true;
    joinBtn.textContent = "입장 중...";

    try {
      // 방 유효성 검증
      const data = await window.db.getRoomData(code);
      currentRoomCode = code;

      // 조인 화면 숨기고 참여자 메인 레이아웃 노출
      joinSection.classList.add("hidden");
      participantSection.classList.remove("hidden");
      roomCodeBadge.textContent = code;

      // 실시간 방 데이터 구독 시작
      unsubscribeRoom = window.db.subscribeRoom(code, (updatedData) => {
        onRoomUpdate(updatedData);
      });

    } catch (e) {
      showJoinError(e.message || "존재하지 않는 방 코드이거나 연결이 원활하지 않습니다.");
      joinBtn.disabled = false;
      joinBtn.textContent = "입장하기";
    }
  }

  function showJoinError(msg) {
    joinError.textContent = msg;
    joinError.classList.remove("hidden");
  }

  // 4. 실시간 동기화 업데이트 핸들러
  function onRoomUpdate(data) {
    const room = data.room;
    roomTitle.textContent = room.title;

    const activeQId = room.activeQuestionId;
    if (!activeQId) {
      // 진행중인 문항이 없는 경우 대기화면
      showState("waiting");
      currentQuestion = null;
      return;
    }

    // 현재 활성 질문 정보 가져오기
    const question = data.questions[activeQId];
    if (!question) {
      showState("waiting");
      currentQuestion = null;
      return;
    }

    currentQuestion = question;

    // 중복 제출 체크: 로컬 스토리지에서 기제출 여부 확인
    if (isQuestionSubmitted(activeQId)) {
      showState("submitted");
      return;
    }

    // 제출하지 않았다면 질문 화면을 렌더링
    showState("question");
    renderQuestion(question);
  }

  // 화면 상태 분기 노출
  function showState(state) {
    stateWaiting.classList.add("hidden");
    stateQuestion.classList.add("hidden");
    stateSubmitted.classList.add("hidden");

    if (state === "waiting") {
      stateWaiting.classList.remove("hidden");
    } else if (state === "question") {
      stateQuestion.classList.remove("hidden");
    } else if (state === "submitted") {
      stateSubmitted.classList.remove("hidden");
    }
  }

  // 5. 질문 양식 렌더링
  function renderQuestion(question) {
    questionText.textContent = question.text;
    
    // 이전 입력값들 비우기
    choiceContainer.innerHTML = "";
    textResponse.value = "";
    textCharCount.textContent = "0/80";
    choiceContainer.classList.add("hidden");
    textContainer.classList.add("hidden");

    if (question.type === "choice") {
      choiceContainer.classList.remove("hidden");
      question.options.forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.className = "option-btn";
        
        const textSpan = document.createElement("span");
        textSpan.textContent = opt;

        const numSpan = document.createElement("span");
        numSpan.className = "option-number";
        numSpan.textContent = idx + 1;

        btn.appendChild(textSpan);
        btn.appendChild(numSpan);

        // 옵션 클릭 시 즉시 제출
        btn.addEventListener("click", () => submitChoiceAnswer(opt));
        choiceContainer.appendChild(btn);
      });
    } else if (question.type === "text") {
      textContainer.classList.remove("hidden");
      renderColorPicker();
    }
  }

  // 포스트잇 컬러 피커 렌더링
  function renderColorPicker() {
    colorPicker.innerHTML = "";
    noteColors.forEach(color => {
      const dot = document.createElement("div");
      dot.className = "color-option";
      dot.style.backgroundColor = color;
      if (color === selectedColor) {
        dot.classList.add("selected");
      }
      dot.addEventListener("click", () => {
        document.querySelectorAll(".color-option").forEach(el => el.classList.remove("selected"));
        dot.classList.add("selected");
        selectedColor = color;
      });
      colorPicker.appendChild(dot);
    });
  }

  // 6. 답변 제출 기능
  async function submitChoiceAnswer(value) {
    if (!currentRoomCode || !currentQuestion) return;

    const responseId = "res_" + Math.random().toString(36).substring(2, 11);
    const response = {
      responseId: responseId,
      questionId: currentQuestion.id,
      type: "choice",
      value: value,
      clientId: clientId
    };

    try {
      await window.db.submitResponse(currentRoomCode, response);
      markQuestionAsSubmitted(currentQuestion.id);
      showState("submitted");
    } catch (e) {
      alert("답변 제출 중 오류가 발생했습니다: " + e.message);
    }
  }

  async function submitTextAnswer() {
    if (!currentRoomCode || !currentQuestion) return;
    const value = textResponse.value.trim();
    if (!value) {
      alert("내용을 입력해 주세요.");
      return;
    }

    submitTextBtn.disabled = true;
    submitTextBtn.textContent = "제출 중...";

    const responseId = "res_" + Math.random().toString(36).substring(2, 11);
    const response = {
      responseId: responseId,
      questionId: currentQuestion.id,
      type: "text",
      value: value,
      noteColor: selectedColor,
      clientId: clientId
    };

    try {
      await window.db.submitResponse(currentRoomCode, response);
      markQuestionAsSubmitted(currentQuestion.id);
      showState("submitted");
    } catch (e) {
      alert("답변 제출 중 오류가 발생했습니다: " + e.message);
    } finally {
      submitTextBtn.disabled = false;
      submitTextBtn.textContent = "의견 제출하기";
    }
  }

  // 7. 로컬 기제출 여부 체크 유틸
  function isQuestionSubmitted(questionId) {
    const key = `submitted_${currentRoomCode}`;
    const submittedList = JSON.parse(localStorage.getItem(key) || "[]");
    return submittedList.includes(questionId);
  }

  function markQuestionAsSubmitted(questionId) {
    const key = `submitted_${currentRoomCode}`;
    const submittedList = JSON.parse(localStorage.getItem(key) || "[]");
    if (!submittedList.includes(questionId)) {
      submittedList.push(questionId);
      localStorage.setItem(key, JSON.stringify(submittedList));
    }
  }
});
