package com.dailytranslate.flashcard.controller;

import com.dailytranslate.common.security.RequestContext;
import com.dailytranslate.flashcard.service.FlashcardService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class FlashcardController {
    private final FlashcardService flashcardService;

    public FlashcardController(FlashcardService flashcardService) {
        this.flashcardService = flashcardService;
    }

    @GetMapping("/api/flashcards")
    public List<Map<String, Object>> listFlashcards() {
        return flashcardService.listFlashcards(RequestContext.getUserId());
    }

    @PostMapping("/api/flashcards")
    public Map<String, Object> createFlashcard(@RequestBody Map<String, Object> body) {
        return flashcardService.createFlashcard(RequestContext.getUserId(), body);
    }

    @DeleteMapping("/api/flashcards")
    public Map<String, Integer> deleteAllFlashcards() {
        return Map.of("deleted_count", flashcardService.deleteAllFlashcards(RequestContext.getUserId()));
    }

    @DeleteMapping("/api/flashcards/{cardId}")
    public Map<String, Boolean> deleteFlashcard(@PathVariable int cardId) {
        flashcardService.deleteFlashcard(RequestContext.getUserId(), cardId);
        return Map.of("deleted", true);
    }

    @GetMapping("/api/anki/status")
    public Map<String, Object> ankiStatus() {
        return flashcardService.ankiStatus(RequestContext.getUserId());
    }

    @PostMapping("/api/anki/sync")
    public Map<String, Object> ankiSync(@RequestBody(required = false) Map<String, Object> body) {
        return flashcardService.ankiSync(RequestContext.getUserId());
    }

    @PostMapping("/api/flashcards/sync-supabase")
    public Map<String, Object> syncSupabase(@RequestBody(required = false) Map<String, Object> body) {
        return flashcardService.syncSupabase(RequestContext.getUserId());
    }

    @GetMapping("/api/known-vocab")
    public List<Map<String, Object>> listKnownVocab() {
        return flashcardService.listKnownVocab(RequestContext.getUserId());
    }

    @PostMapping("/api/known-vocab")
    public Map<String, Object> addKnownVocab(@RequestBody Map<String, String> body) {
        return flashcardService.addKnownVocab(RequestContext.getUserId(), body);
    }

    @DeleteMapping("/api/known-vocab/{vocabId}")
    public Map<String, Boolean> deleteKnownVocab(@PathVariable int vocabId) {
        flashcardService.deleteKnownVocab(RequestContext.getUserId(), vocabId);
        return Map.of("deleted", true);
    }
}
