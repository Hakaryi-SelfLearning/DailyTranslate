package com.dailytranslate.flashcard.service;

import java.util.List;
import java.util.Map;

public interface FlashcardService {
    List<Map<String, Object>> listFlashcards(String uid);
    Map<String, Object> createFlashcard(String uid, Map<String, Object> body);
    int deleteAllFlashcards(String uid);
    void deleteFlashcard(String uid, int cardId);
    Map<String, Object> ankiStatus(String uid);
    Map<String, Object> ankiSync(String uid);
    Map<String, Object> syncSupabase(String uid);
    List<Map<String, Object>> listKnownVocab(String uid);
    Map<String, Object> addKnownVocab(String uid, Map<String, String> body);
    void deleteKnownVocab(String uid, int vocabId);
}
