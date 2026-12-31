package com.dailytranslate.lesson.repository;

import com.dailytranslate.lesson.entity.Article;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ArticleRepository extends JpaRepository<Article, Integer> {
    long countByUserId(String userId);
    long countByUserIdAndSourceNameNot(String userId, String sourceName);

    @Query("SELECT a.sourceUrl FROM Article a WHERE a.sourceUrl <> '' AND a.userId = :userId")
    List<String> findNonEmptySourceUrlsByUserId(@Param("userId") String userId);
}
