/**
 * 멘티미터 웹앱용 Google Apps Script 백엔드 코드
 * 
 * [설치 방법]
 * 1. 구글 스프레드시트를 생성합니다.
 * 2. 상단 메뉴에서 [확장 프로그램] > [Apps Script]를 클릭합니다.
 * 3. 기존 코드를 모두 지우고 이 코드를 복사해서 붙여넣습니다.
 * 4. 우측 상단의 [배포] > [새 배포]를 클릭합니다.
 * 5. 유형 선택(톱니바퀴)에서 [웹앱]을 선택합니다.
 * 6. 설정을 다음과 같이 변경합니다.
 *    - 설명: 멘티미터 웹앱 API
 *    - 다음 사용자 권한으로 실행: 나 (본인의 구글 계정)
 *    - 액세스 권한이 있는 사용자: 모든 사용자 (Anyone)
 * 7. [배포] 버튼을 클릭하고 액세스 승인을 완료합니다.
 * 8. 배포 완료 후 제공되는 '웹앱 URL'을 복사하여 admin.html 설정 창에 입력합니다.
 */

// CORS 및 JSON 응답 처리를 위한 헬퍼
function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// 초기 스프레드시트 세트업 (시트가 없으면 자동 생성)
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // 1. Rooms 시트
  let roomsSheet = ss.getSheetByName("Rooms");
  if (!roomsSheet) {
    roomsSheet = ss.insertSheet("Rooms");
    roomsSheet.appendRow(["roomCode", "title", "activeQuestionId", "highlightedNoteId", "questionOrder", "updatedAt"]);
    roomsSheet.getRange(1, 1, 1, 6).setFontWeight("bold");
  }
  
  // 2. Questions 시트
  let questionsSheet = ss.getSheetByName("Questions");
  if (!questionsSheet) {
    questionsSheet = ss.insertSheet("Questions");
    questionsSheet.appendRow(["roomCode", "questionId", "type", "text", "options", "createdAt"]);
    questionsSheet.getRange(1, 1, 1, 6).setFontWeight("bold");
  }
  
  // 3. Responses 시트
  let responsesSheet = ss.getSheetByName("Responses");
  if (!responsesSheet) {
    responsesSheet = ss.insertSheet("Responses");
    responsesSheet.appendRow(["roomCode", "responseId", "questionId", "type", "value", "noteColor", "clientId", "submittedAt"]);
    responsesSheet.getRange(1, 1, 1, 8).setFontWeight("bold");
  }
}

// 헬퍼: 특정 시트의 데이터를 객체 배열로 반환
function getSheetData(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  
  const headers = values[0];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = values[i][j];
    }
    rows.push(row);
  }
  return rows;
}

// GET 요청 처리: 특정 방의 상태, 질문 목록, 답변 목록 가져오기
function doGet(e) {
  setupSheets();
  
  const params = e.parameter;
  const action = params.action;
  const roomCode = params.roomCode;
  
  if (!roomCode) {
    return jsonResponse({ success: false, error: "roomCode가 제공되지 않았습니다." });
  }
  
  const code = roomCode.toUpperCase().trim();
  
  // 방 정보 확인
  const rooms = getSheetData("Rooms");
  const room = rooms.find(r => String(r.roomCode).toUpperCase() === code);
  
  if (!room) {
    return jsonResponse({ success: false, error: "존재하지 않는 방 코드입니다." });
  }
  
  // JSON 파싱 필요 항목 처리
  let questionOrder = [];
  if (room.questionOrder) {
    try {
      questionOrder = JSON.parse(room.questionOrder);
    } catch (err) {
      // 쉼표 구분자 방어 코드
      questionOrder = room.questionOrder.split(",").map(id => id.trim()).filter(Boolean);
    }
  }
  
  // 질문 목록 가져오기 (해당 방의 질문들)
  const allQuestions = getSheetData("Questions");
  const questions = {};
  allQuestions.forEach(q => {
    if (String(q.roomCode).toUpperCase() === code) {
      let options = [];
      try {
        options = JSON.parse(q.options);
      } catch (err) {
        options = q.options ? [q.options] : [];
      }
      questions[q.questionId] = {
        id: q.questionId,
        type: q.type,
        text: q.text,
        options: options,
        createdAt: q.createdAt
      };
    }
  });
  
  // 답변 목록 가져오기 (해당 방의 답변들)
  const allResponses = getSheetData("Responses");
  const responses = {};
  allResponses.forEach(r => {
    if (String(r.roomCode).toUpperCase() === code) {
      responses[r.responseId] = {
        id: r.responseId,
        questionId: r.questionId,
        type: r.type,
        value: r.value,
        noteColor: r.noteColor || "",
        clientId: r.clientId,
        submittedAt: r.submittedAt
      };
    }
  });
  
  return jsonResponse({
    success: true,
    room: {
      roomCode: room.roomCode,
      title: room.title,
      activeQuestionId: room.activeQuestionId || null,
      highlightedNoteId: room.highlightedNoteId || null,
      questionOrder: questionOrder,
      updatedAt: room.updatedAt
    },
    questions: questions,
    responses: responses
  });
}

// POST 요청 처리: 데이터 수정
function doPost(e) {
  setupSheets();
  
  let payload;
  try {
    payload = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonResponse({ success: false, error: "올바르지 않은 JSON 데이터입니다." });
  }
  
  const action = payload.action;
  const roomCode = payload.roomCode ? payload.roomCode.toUpperCase().trim() : null;
  
  if (!roomCode) {
    return jsonResponse({ success: false, error: "roomCode는 필수 필드입니다." });
  }
  
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  
  try {
    if (action === "createRoom") {
      const roomsSheet = ss.getSheetByName("Rooms");
      const rooms = getSheetData("Rooms");
      const exists = rooms.some(r => String(r.roomCode).toUpperCase() === roomCode);
      
      if (exists) {
        return jsonResponse({ success: false, error: "이미 존재하는 방 코드입니다." });
      }
      
      roomsSheet.appendRow([
        roomCode,
        payload.title || "새 참여형 방",
        "", // activeQuestionId
        "", // highlightedNoteId
        "[]", // questionOrder
        new Date().getTime() // updatedAt
      ]);
      
      return jsonResponse({ success: true, message: "방이 성공적으로 생성되었습니다." });
      
    } else {
      // 나머지 액션은 방이 실제로 존재하는지 먼저 확인
      const roomsSheet = ss.getSheetByName("Rooms");
      const rooms = getSheetData("Rooms");
      let roomRowIndex = -1;
      let targetRoom = null;
      
      for (let i = 0; i < rooms.length; i++) {
        if (String(rooms[i].roomCode).toUpperCase() === roomCode) {
          roomRowIndex = i + 2; // 헤더 라인(+1) 및 1-indexed(+1)
          targetRoom = rooms[i];
          break;
        }
      }
      
      if (!targetRoom) {
        return jsonResponse({ success: false, error: "존재하지 않는 방입니다." });
      }
      
      // 공통: 방 업데이트 시간 갱신 헬퍼
      const touchRoom = () => {
        roomsSheet.getRange(roomRowIndex, 6).setValue(new Date().getTime());
      };
      
      if (action === "addQuestion") {
        const questionsSheet = ss.getSheetByName("Questions");
        const qId = payload.questionId;
        
        // 질문 시트에 한 행 추가
        questionsSheet.appendRow([
          roomCode,
          qId,
          payload.type,
          payload.text,
          JSON.stringify(payload.options || []),
          new Date().getTime()
        ]);
        
        // 방의 questionOrder 목록 업데이트
        let order = [];
        try { order = JSON.parse(targetRoom.questionOrder || "[]"); } catch(e) {}
        order.push(qId);
        
        roomsSheet.getRange(roomRowIndex, 5).setValue(JSON.stringify(order));
        touchRoom();
        
        return jsonResponse({ success: true });
        
      } else if (action === "updateQuestionOrder") {
        roomsSheet.getRange(roomRowIndex, 5).setValue(JSON.stringify(payload.questionOrder));
        touchRoom();
        return jsonResponse({ success: true });
        
      } else if (action === "updateActiveQuestion") {
        roomsSheet.getRange(roomRowIndex, 3).setValue(payload.activeQuestionId || "");
        // 활성화 질문이 바뀔 때는 포스트잇 하이라이트도 초기화해 줌
        roomsSheet.getRange(roomRowIndex, 4).setValue("");
        touchRoom();
        return jsonResponse({ success: true });
        
      } else if (action === "updateHighlightedNote") {
        roomsSheet.getRange(roomRowIndex, 4).setValue(payload.highlightedNoteId || "");
        touchRoom();
        return jsonResponse({ success: true });
        
      } else if (action === "submitResponse") {
        const responsesSheet = ss.getSheetByName("Responses");
        responsesSheet.appendRow([
          roomCode,
          payload.responseId,
          payload.questionId,
          payload.type,
          payload.value,
          payload.noteColor || "",
          payload.clientId,
          new Date().getTime()
        ]);
        touchRoom();
        return jsonResponse({ success: true });
        
      } else if (action === "deleteResponse") {
        const responsesSheet = ss.getSheetByName("Responses");
        const responses = getSheetData("Responses");
        let deleted = false;
        
        // 역순 탐색하여 행 삭제 (행 번호 밀림 방지)
        for (let i = responses.length - 1; i >= 0; i--) {
          if (responses[i].responseId === payload.responseId) {
            responsesSheet.deleteRow(i + 2);
            deleted = true;
          }
        }
        
        // 강조 중인 답변이 삭제된 것이라면 하이라이트도 해제
        if (targetRoom.highlightedNoteId === payload.responseId) {
          roomsSheet.getRange(roomRowIndex, 4).setValue("");
        }
        
        touchRoom();
        return jsonResponse({ success: deleted });
        
      } else if (action === "deleteQuestion") {
        const qId = payload.questionId;
        
        // 1. Questions에서 질문 행 삭제
        const questionsSheet = ss.getSheetByName("Questions");
        const questions = getSheetData("Questions");
        for (let i = questions.length - 1; i >= 0; i--) {
          if (questions[i].questionId === qId && String(questions[i].roomCode).toUpperCase() === roomCode) {
            questionsSheet.deleteRow(i + 2);
          }
        }
        
        // 2. Responses에서 해당 질문의 모든 응답 행 삭제
        const responsesSheet = ss.getSheetByName("Responses");
        const responses = getSheetData("Responses");
        for (let i = responses.length - 1; i >= 0; i--) {
          if (responses[i].questionId === qId && String(responses[i].roomCode).toUpperCase() === roomCode) {
            responsesSheet.deleteRow(i + 2);
          }
        }
        
        // 3. Rooms의 questionOrder에서 질문 ID 제거
        let order = [];
        try { order = JSON.parse(targetRoom.questionOrder || "[]"); } catch(e) {}
        order = order.filter(id => id !== qId);
        roomsSheet.getRange(roomRowIndex, 5).setValue(JSON.stringify(order));
        
        // 4. 만약 삭제한 질문이 활성 질문이었다면 활성 질문도 해제
        if (targetRoom.activeQuestionId === qId) {
          roomsSheet.getRange(roomRowIndex, 3).setValue("");
          roomsSheet.getRange(roomRowIndex, 4).setValue("");
        }
        
        touchRoom();
        return jsonResponse({ success: true });
      }
    }
  } catch (err) {
    return jsonResponse({ success: false, error: err.toString() });
  }
  
  return jsonResponse({ success: false, error: "유효하지 않은 요청(Action)입니다." });
}
