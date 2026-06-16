/**
 * 멘티미터 하이브리드 DB 어댑터 (GAS + BroadcastChannel)
 * 
 * 외부 API는 단일한 Promise/Callback 패턴으로 노출되며,
 * 내부적으로 GAS 웹앱 설정 유무에 따라 [로컬 데모 모드]와 [구글 시트 연동 모드]를 자동 전환합니다.
 */

class HybridDB {
  constructor() {
    this.gasUrlKey = "mentimeter_gas_url";
    this.localModeKey = "mentimeter_use_local";
    this.defaultGasUrl = "https://script.google.com/macros/s/AKfycbwBvjA0fEBZnULfkmSGYwXRarlk7h6oYLipwy8d3_zIDGtwoCLbkG-OLxJ7Comc06z8FQ/exec";
    this.localPrefix = "mentimeter_room_";
    this.pollingIntervalMs = 3000; // GAS 폴링 주기 (3초)
  }

  // 1. 설정 관리
  getGasUrl() {
    const saved = localStorage.getItem(this.gasUrlKey);
    if (saved === "") return ""; // 의도적으로 로컬 모드를 하기 위해 비운 경우
    return saved || this.defaultGasUrl;
  }

  setGasUrl(url) {
    if (url) {
      localStorage.setItem(this.gasUrlKey, url.trim());
      localStorage.removeItem(this.localModeKey);
    } else {
      // 명시적으로 로컬 모드를 켜기 위해 빈 값을 저장할 때
      localStorage.setItem(this.gasUrlKey, "");
      localStorage.setItem(this.localModeKey, "true");
    }
  }

  isGasMode() {
    if (localStorage.getItem(this.localModeKey) === "true") {
      return false;
    }
    return this.getGasUrl().length > 0;
  }

  // 2. 내부 로컬 드라이버 (BroadcastChannel + LocalStorage)
  _getLocalRoom(roomCode) {
    const data = localStorage.getItem(this.localPrefix + roomCode.toUpperCase());
    if (!data) return null;
    try {
      return JSON.parse(data);
    } catch (e) {
      return null;
    }
  }

  _saveLocalRoom(roomCode, data) {
    data.room.updatedAt = new Date().getTime();
    localStorage.setItem(this.localPrefix + roomCode.toUpperCase(), JSON.stringify(data));
    
    // BroadcastChannel을 통해 로컬의 다른 탭들에 데이터 갱신 알림
    const channel = new BroadcastChannel("menti_bc_" + roomCode.toUpperCase());
    channel.postMessage({ type: "UPDATED", updatedAt: data.room.updatedAt });
    channel.close();
  }

  // 3. 외부 API 인터페이스

  /**
   * 방 생성
   */
  async createRoom(roomCode, title) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "createRoom",
          roomCode: code,
          title: title
        })
      });
      const resData = await response.json();
      if (!resData.success) {
        throw new Error(resData.error || "방 생성 실패");
      }
      return resData;
    } else {
      // 로컬 모드
      if (this._getLocalRoom(code)) {
        throw new Error("이미 존재하는 방 코드입니다.");
      }
      const initialData = {
        room: {
          roomCode: code,
          title: title,
          activeQuestionId: null,
          highlightedNoteId: null,
          questionOrder: [],
          updatedAt: new Date().getTime()
        },
        questions: {},
        responses: {}
      };
      this._saveLocalRoom(code, initialData);
      return { success: true };
    }
  }

  /**
   * 방 데이터 단발성 조회
   */
  async getRoomData(roomCode) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const url = `${this.getGasUrl()}?action=getRoom&roomCode=${code}`;
      const response = await fetch(url);
      const resData = await response.json();
      if (!resData.success) {
        throw new Error(resData.error || "방 데이터를 가져오지 못했습니다.");
      }
      return resData;
    } else {
      // 로컬 모드
      const localData = this._getLocalRoom(code);
      if (!localData) {
        throw new Error("존재하지 않는 방 코드입니다.");
      }
      return { success: true, ...localData };
    }
  }

  /**
   * 실시간 방 구독 (데이터 변화 감지)
   * @param {string} roomCode 방 코드
   * @param {function} callback 데이터 갱신 시 실행될 콜백 함수
   * @returns {function} 구독 해제(unsubscribe) 함수
   */
  subscribeRoom(roomCode, callback) {
    const code = roomCode.toUpperCase().trim();
    let isSubscribed = true;
    let lastUpdatedAt = 0;

    // 구독 내부 실행부
    const handleUpdate = (data) => {
      if (!isSubscribed) return;
      if (data && data.room) {
        const currentUpdated = Number(data.room.updatedAt || 0);
        if (currentUpdated !== lastUpdatedAt) {
          lastUpdatedAt = currentUpdated;
          callback(data);
        }
      }
    };

    if (this.isGasMode()) {
      // GAS 모드: 주기적 스마트 폴링
      const fetchUpdate = async () => {
        try {
          const data = await this.getRoomData(code);
          handleUpdate(data);
        } catch (e) {
          console.error("GAS Polling Error: ", e);
        }
      };

      // 즉시 최초 1회 실행 후 인터벌 등록
      fetchUpdate();
      const intervalId = setInterval(() => {
        if (isSubscribed) fetchUpdate();
      }, this.pollingIntervalMs);

      // 구독 해제 반환
      return () => {
        isSubscribed = false;
        clearInterval(intervalId);
      };
    } else {
      // 로컬 모드: BroadcastChannel 이벤트 리스너 기반 즉시 동기화
      const bc = new BroadcastChannel("menti_bc_" + code);
      
      const fetchLocal = () => {
        const localData = this._getLocalRoom(code);
        if (localData) {
          handleUpdate({ success: true, ...localData });
        }
      };

      bc.onmessage = (event) => {
        if (event.data && event.data.type === "UPDATED") {
          fetchLocal();
        }
      };

      // 즉시 최초 1회 실행
      fetchLocal();

      // 구독 해제 반환
      return () => {
        isSubscribed = false;
        bc.close();
      };
    }
  }

  /**
   * 질문 추가
   */
  async addQuestion(roomCode, question) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "addQuestion",
          roomCode: code,
          ...question
        })
      });
      return await response.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");
      
      roomData.questions[question.questionId] = {
        id: question.questionId,
        type: question.type,
        text: question.text,
        options: question.options || [],
        createdAt: new Date().getTime()
      };
      roomData.room.questionOrder.push(question.questionId);
      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }

  /**
   * 질문 삭제
   */
  async deleteQuestion(roomCode, questionId) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "deleteQuestion",
          roomCode: code,
          questionId: questionId
        })
      });
      return await response.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");

      // 질문 삭제
      delete roomData.questions[questionId];
      // 순서에서 제거
      roomData.room.questionOrder = roomData.room.questionOrder.filter(id => id !== questionId);
      
      // 해당 질문에 달렸던 답변들 삭제
      for (let resId in roomData.responses) {
        if (roomData.responses[resId].questionId === questionId) {
          delete roomData.responses[resId];
        }
      }

      // 활성 질문이 삭제된 경우 초기화
      if (roomData.room.activeQuestionId === questionId) {
        roomData.room.activeQuestionId = null;
        roomData.room.highlightedNoteId = null;
      }

      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }

  /**
   * 질문 순서 변경
   */
  async updateQuestionOrder(roomCode, questionOrder) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "updateQuestionOrder",
          roomCode: code,
          questionOrder: questionOrder
        })
      });
      return await response.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");

      roomData.room.questionOrder = questionOrder;
      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }

  /**
   * 활성 문항 전환
   */
  async updateActiveQuestion(roomCode, activeQuestionId) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "updateActiveQuestion",
          roomCode: code,
          activeQuestionId: activeQuestionId
        })
      });
      return await response.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");

      roomData.room.activeQuestionId = activeQuestionId;
      roomData.room.highlightedNoteId = null; // 문항이 바뀔 때는 포스트잇 강조도 해제
      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }

  /**
   * 포스트잇 하이라이트 토글
   */
  async updateHighlightedNote(roomCode, highlightedNoteId) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "updateHighlightedNote",
          roomCode: code,
          highlightedNoteId: highlightedNoteId
        })
      });
      return await response.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");

      roomData.room.highlightedNoteId = highlightedNoteId;
      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }

  /**
   * 답변 제출
   */
  async submitResponse(roomCode, response) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const responseApi = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "submitResponse",
          roomCode: code,
          ...response
        })
      });
      return await responseApi.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");

      roomData.responses[response.responseId] = {
        id: response.responseId,
        questionId: response.questionId,
        type: response.type,
        value: response.value,
        noteColor: response.noteColor || "",
        clientId: response.clientId,
        submittedAt: new Date().getTime()
      };
      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }

  /**
   * 답변 삭제
   */
  async deleteResponse(roomCode, responseId) {
    const code = roomCode.toUpperCase().trim();
    if (this.isGasMode()) {
      const response = await fetch(this.getGasUrl(), {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "deleteResponse",
          roomCode: code,
          responseId: responseId
        })
      });
      return await response.json();
    } else {
      const roomData = this._getLocalRoom(code);
      if (!roomData) throw new Error("방을 찾을 수 없습니다.");

      delete roomData.responses[responseId];
      if (roomData.room.highlightedNoteId === responseId) {
        roomData.room.highlightedNoteId = null;
      }
      this._saveLocalRoom(code, roomData);
      return { success: true };
    }
  }
}

// 글로벌 싱글톤 인스턴스 노출
window.db = new HybridDB();
