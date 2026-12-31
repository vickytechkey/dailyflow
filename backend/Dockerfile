FROM rust:1.90-slim AS builder
WORKDIR /app
COPY Cargo.toml ./
COPY migrations ./migrations
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=builder /app/target/release/personal-planner-sync /app/personal-planner-sync
EXPOSE 8080
CMD ["/app/personal-planner-sync"]
