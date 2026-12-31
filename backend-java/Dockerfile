# Stage 1: Build JAR with Maven + JDK 21
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn dependency:go-offline -B
COPY src ./src
RUN mvn package -DskipTests -B

# Stage 2: Minimal JRE 21 runtime
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
ENV DB_PATH=/app/data/daily_translate.db \
    PORT=8000
COPY --from=build /app/target/dailytranslate-backend-1.0.0.jar app.jar
RUN mkdir -p /app/data /app/covers
EXPOSE 8000
ENTRYPOINT ["java", "-jar", "app.jar"]
