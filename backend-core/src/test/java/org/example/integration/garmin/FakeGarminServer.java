package org.example.integration.garmin;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

/** Local stand-in for the provider; every credential value here is an obvious fake. */
final class FakeGarminServer implements AutoCloseable {

    static final String FAKE_KEY = "FAKE-API-KEY-do-not-leak-0001";
    static final String FAKE_TOKEN = "FAKE-ACCESS-TOKEN-do-not-leak-0002";

    record Reply(int status, String body, String retryAfter, long delayMs, String location) {
        static Reply ok(String body) {
            return new Reply(200, body, null, 0, null);
        }

        static Reply status(int status) {
            return new Reply(status, "{}", null, 0, null);
        }
    }

    final AtomicInteger tokenCalls = new AtomicInteger();
    final AtomicInteger listCalls = new AtomicInteger();
    final List<String> tokenAuthHeaders = new CopyOnWriteArrayList<>();
    final List<String> listAuthHeaders = new CopyOnWriteArrayList<>();
    final List<String> listQueries = new CopyOnWriteArrayList<>();
    volatile Function<Integer, Reply> tokenReply = call -> Reply.ok("{\"access_token\":\"" + FAKE_TOKEN + "\"}");
    volatile Function<Integer, Reply> listReply = call -> Reply.ok("[]");

    private final HttpServer server;

    FakeGarminServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        server.createContext("/token", exchange -> {
            tokenAuthHeaders.add(String.valueOf(exchange.getRequestHeaders().getFirst("Authorization")));
            respond(exchange, tokenReply.apply(tokenCalls.incrementAndGet()));
        });
        server.createContext("/activities", exchange -> {
            listAuthHeaders.add(String.valueOf(exchange.getRequestHeaders().getFirst("Authorization")));
            listQueries.add(String.valueOf(exchange.getRequestURI().getQuery()));
            respond(exchange, listReply.apply(listCalls.incrementAndGet()));
        });
        server.createContext("/sink", exchange -> {
            listAuthHeaders.add("SINK:" + exchange.getRequestHeaders().getFirst("Authorization"));
            respond(exchange, Reply.ok("[]"));
        });
        server.start();
    }

    String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    private static void respond(HttpExchange exchange, Reply reply) throws IOException {
        try {
            if (reply.delayMs() > 0) {
                Thread.sleep(reply.delayMs());
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
        byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        if (reply.retryAfter() != null) {
            exchange.getResponseHeaders().add("Retry-After", reply.retryAfter());
        }
        if (reply.location() != null) {
            exchange.getResponseHeaders().add("Location", reply.location());
        }
        exchange.sendResponseHeaders(reply.status(), bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    static String activity(String id, String typeKey, String startGmt, double seconds, Double meters, Integer hr) {
        return "{\"activityId\":" + id + ",\"activityName\":\"Synthetic\",\"activityType\":{\"typeKey\":\"" + typeKey
                + "\"},\"startTimeGMT\":\"" + startGmt + "\",\"duration\":" + seconds
                + (meters == null ? "" : ",\"distance\":" + meters)
                + (hr == null ? "" : ",\"averageHR\":" + hr) + "}";
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
