#ifndef MINI_CPP_HTTPLIB_H
#define MINI_CPP_HTTPLIB_H

#include <algorithm>
#include <cstring>
#include <functional>
#include <iostream>
#include <map>
#include <sstream>
#include <string>

#ifdef _WIN32
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0601
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
using socket_t = SOCKET;
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
using socket_t = int;
#define INVALID_SOCKET (-1)
#define SOCKET_ERROR (-1)
#endif

namespace httplib {

namespace detail {
#ifdef _WIN32
template <typename T>
T winsock_proc(const char *name) {
    static HMODULE ws2 = LoadLibraryA("ws2_32.dll");
    return ws2 ? reinterpret_cast<T>(GetProcAddress(ws2, name)) : nullptr;
}

inline bool net_startup() {
    using Fn = int (WSAAPI *)(WORD, LPWSADATA);
    Fn fn = winsock_proc<Fn>("WSAStartup");
    WSADATA data;
    return fn && fn(MAKEWORD(2, 2), &data) == 0;
}

inline void net_cleanup() {
    using Fn = int (WSAAPI *)();
    Fn fn = winsock_proc<Fn>("WSACleanup");
    if (fn) fn();
}

inline socket_t net_socket(int af, int type, int protocol) {
    using Fn = SOCKET (WSAAPI *)(int, int, int);
    Fn fn = winsock_proc<Fn>("socket");
    return fn ? fn(af, type, protocol) : INVALID_SOCKET;
}

inline int net_setsockopt(socket_t s, int level, int optname, const char *optval, int optlen) {
    using Fn = int (WSAAPI *)(SOCKET, int, int, const char *, int);
    Fn fn = winsock_proc<Fn>("setsockopt");
    return fn ? fn(s, level, optname, optval, optlen) : SOCKET_ERROR;
}

inline int net_bind(socket_t s, const sockaddr *name, int namelen) {
    using Fn = int (WSAAPI *)(SOCKET, const sockaddr *, int);
    Fn fn = winsock_proc<Fn>("bind");
    return fn ? fn(s, name, namelen) : SOCKET_ERROR;
}

inline int net_listen(socket_t s, int backlog) {
    using Fn = int (WSAAPI *)(SOCKET, int);
    Fn fn = winsock_proc<Fn>("listen");
    return fn ? fn(s, backlog) : SOCKET_ERROR;
}

inline socket_t net_accept(socket_t s, sockaddr *addr, int *addrlen) {
    using Fn = SOCKET (WSAAPI *)(SOCKET, sockaddr *, int *);
    Fn fn = winsock_proc<Fn>("accept");
    return fn ? fn(s, addr, addrlen) : INVALID_SOCKET;
}

inline int net_recv(socket_t s, char *buf, int len, int flags) {
    using Fn = int (WSAAPI *)(SOCKET, char *, int, int);
    Fn fn = winsock_proc<Fn>("recv");
    return fn ? fn(s, buf, len, flags) : SOCKET_ERROR;
}

inline int net_send(socket_t s, const char *buf, int len, int flags) {
    using Fn = int (WSAAPI *)(SOCKET, const char *, int, int);
    Fn fn = winsock_proc<Fn>("send");
    return fn ? fn(s, buf, len, flags) : SOCKET_ERROR;
}

inline int net_close(socket_t s) {
    using Fn = int (WSAAPI *)(SOCKET);
    Fn fn = winsock_proc<Fn>("closesocket");
    return fn ? fn(s) : SOCKET_ERROR;
}

inline unsigned short net_htons(unsigned short value) {
    return static_cast<unsigned short>((value << 8) | (value >> 8));
}

inline unsigned long net_addr(const std::string &host) {
    unsigned int a = 0, b = 0, c = 0, d = 0;
    if (std::sscanf(host.c_str(), "%u.%u.%u.%u", &a, &b, &c, &d) == 4) {
        return (a & 255) | ((b & 255) << 8) | ((c & 255) << 16) | ((d & 255) << 24);
    }
    return INADDR_ANY;
}
#else
inline bool net_startup() { return true; }
inline void net_cleanup() {}
inline socket_t net_socket(int af, int type, int protocol) { return socket(af, type, protocol); }
inline int net_setsockopt(socket_t s, int level, int optname, const char *optval, int optlen) { return setsockopt(s, level, optname, optval, optlen); }
inline int net_bind(socket_t s, const sockaddr *name, socklen_t namelen) { return bind(s, name, namelen); }
inline int net_listen(socket_t s, int backlog) { return ::listen(s, backlog); }
inline socket_t net_accept(socket_t s, sockaddr *addr, socklen_t *addrlen) { return accept(s, addr, addrlen); }
inline int net_recv(socket_t s, char *buf, int len, int flags) { return static_cast<int>(recv(s, buf, len, flags)); }
inline int net_send(socket_t s, const char *buf, int len, int flags) { return static_cast<int>(send(s, buf, len, flags)); }
inline int net_close(socket_t s) { return close(s); }
inline unsigned short net_htons(unsigned short value) { return htons(value); }
inline unsigned long net_addr(const std::string &host) { return inet_addr(host.c_str()); }
#endif
} // namespace detail

struct Request {
    std::string method;
    std::string path;
    std::string body;
    std::map<std::string, std::string> headers;
};

struct Response {
    int status = 200;
    std::string body;
    std::string content_type = "text/plain";

    void set_content(const std::string &content, const std::string &type) {
        body = content;
        content_type = type;
    }
};

class Server {
public:
    using Handler = std::function<void(const Request &, Response &)>;

    void Get(const std::string &pattern, Handler handler) { get_handlers_[pattern] = handler; }
    void Post(const std::string &pattern, Handler handler) { post_handlers_[pattern] = handler; }

    bool listen(const char *host, int port) {
        if (!detail::net_startup()) return false;
        socket_t server_fd = detail::net_socket(AF_INET, SOCK_STREAM, 0);
        if (server_fd == INVALID_SOCKET) return false;

        int opt = 1;
        detail::net_setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char *>(&opt), sizeof(opt));

        sockaddr_in address{};
        address.sin_family = AF_INET;
        address.sin_port = detail::net_htons(static_cast<unsigned short>(port));
        address.sin_addr.s_addr = detail::net_addr(host);
        if (std::string(host) == "0.0.0.0") address.sin_addr.s_addr = INADDR_ANY;

        if (detail::net_bind(server_fd, reinterpret_cast<sockaddr *>(&address), sizeof(address)) == SOCKET_ERROR) {
            detail::net_close(server_fd);
            return false;
        }
        if (detail::net_listen(server_fd, 16) == SOCKET_ERROR) {
            detail::net_close(server_fd);
            return false;
        }

        std::cout << "Server running at http://" << host << ":" << port << std::endl;
        while (true) {
            sockaddr_in client_addr{};
#ifdef _WIN32
            int client_len = sizeof(client_addr);
#else
            socklen_t client_len = sizeof(client_addr);
#endif
            socket_t client = detail::net_accept(server_fd, reinterpret_cast<sockaddr *>(&client_addr), &client_len);
            if (client == INVALID_SOCKET) continue;
            handle_client(client);
            detail::net_close(client);
        }
        detail::net_close(server_fd);
        detail::net_cleanup();
        return true;
    }

private:
    std::map<std::string, Handler> get_handlers_;
    std::map<std::string, Handler> post_handlers_;

    static std::string trim(const std::string &s) {
        size_t start = s.find_first_not_of(" \t\r\n");
        size_t end = s.find_last_not_of(" \t\r\n");
        if (start == std::string::npos) return "";
        return s.substr(start, end - start + 1);
    }

    static std::string status_text(int status) {
        if (status == 200) return "OK";
        if (status == 400) return "Bad Request";
        if (status == 404) return "Not Found";
        if (status == 500) return "Internal Server Error";
        return "OK";
    }

    void handle_client(socket_t client) {
        std::string raw;
        char buffer[8192];
        int received = 0;
        while ((received = detail::net_recv(client, buffer, sizeof(buffer), 0)) > 0) {
            raw.append(buffer, received);
            size_t header_end = raw.find("\r\n\r\n");
            if (header_end != std::string::npos) {
                size_t content_length = parse_content_length(raw.substr(0, header_end));
                size_t current_body = raw.size() - header_end - 4;
                if (current_body >= content_length) break;
            }
            if (raw.size() > 1024 * 1024) break;
        }

        Request req;
        Response res;
        parse_request(raw, req);

        auto &handlers = req.method == "POST" ? post_handlers_ : get_handlers_;
        auto it = handlers.find(req.path);
        if (it != handlers.end()) {
            it->second(req, res);
        } else {
            res.status = 404;
            res.set_content("Not found", "text/plain");
        }
        send_response(client, res);
    }

    size_t parse_content_length(const std::string &header) {
        std::istringstream stream(header);
        std::string line;
        while (std::getline(stream, line)) {
            if (!line.empty() && line.back() == '\r') line.pop_back();
            std::string lower = line;
            std::transform(lower.begin(), lower.end(), lower.begin(), ::tolower);
            if (lower.rfind("content-length:", 0) == 0) {
                return static_cast<size_t>(std::stoul(trim(line.substr(15))));
            }
        }
        return 0;
    }

    void parse_request(const std::string &raw, Request &req) {
        size_t header_end = raw.find("\r\n\r\n");
        std::string head = header_end == std::string::npos ? raw : raw.substr(0, header_end);
        req.body = header_end == std::string::npos ? "" : raw.substr(header_end + 4);

        std::istringstream stream(head);
        std::string line;
        if (std::getline(stream, line)) {
            if (!line.empty() && line.back() == '\r') line.pop_back();
            std::istringstream first(line);
            first >> req.method >> req.path;
            size_t query = req.path.find('?');
            if (query != std::string::npos) req.path = req.path.substr(0, query);
        }
        while (std::getline(stream, line)) {
            if (!line.empty() && line.back() == '\r') line.pop_back();
            size_t colon = line.find(':');
            if (colon != std::string::npos) {
                req.headers[trim(line.substr(0, colon))] = trim(line.substr(colon + 1));
            }
        }
    }

    void send_response(socket_t client, const Response &res) {
        std::ostringstream out;
        out << "HTTP/1.1 " << res.status << " " << status_text(res.status) << "\r\n";
        out << "Content-Type: " << res.content_type << "\r\n";
        out << "Content-Length: " << res.body.size() << "\r\n";
        out << "Access-Control-Allow-Origin: *\r\n";
        out << "Connection: close\r\n\r\n";
        out << res.body;
        std::string data = out.str();
        detail::net_send(client, data.c_str(), static_cast<int>(data.size()), 0);
    }
};

} // namespace httplib

#endif
