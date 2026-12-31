package com.dailytranslate.analytics.repository;

import com.dailytranslate.analytics.entity.UserStudyLog;
import com.dailytranslate.analytics.entity.UserStudyLogId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface UserStudyLogRepository extends JpaRepository<UserStudyLog, UserStudyLogId> {

    @Query("SELECT u.studyDate FROM UserStudyLog u WHERE u.userId = :userId ORDER BY u.studyDate ASC")
    List<String> findStudyDatesByUserId(@Param("userId") String userId);
}
