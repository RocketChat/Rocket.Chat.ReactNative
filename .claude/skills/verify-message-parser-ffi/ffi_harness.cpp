#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <string>

#include "MessageParserFfi.hpp"

using margelo::nitro::rocketchat::messageparser::parseToJson;

namespace {

int failures = 0;

void expect(bool condition, const char* description) {
  if (!condition) {
    std::fprintf(stderr, "FAIL: %s\n", description);
    failures++;
  }
}

template <typename Exception>
std::string messageOf(const std::string& input, const std::string& options) {
  try {
    parseToJson(input, options);
  } catch (const Exception& error) {
    return error.what();
  }
  return "";
}

} // namespace

int main() {
  for (int round = 0; round < 200; round++) {
    expect(parseToJson("**hi**", "{}").rfind("[{\"type\":\"PARAGRAPH\"", 0) == 0, "parses bold text");
    expect(parseToJson("", "{}") == "[]", "parses the empty string");
    expect(parseToJson(std::string("a\xED\xA0\x80" "b", 5), "{}").find("a\xEF\xBF\xBD") != std::string::npos,
           "replaces invalid UTF-8");
    expect(parseToJson(std::string(1, '\0'), "{}").rfind("[", 0) == 0, "parses an embedded NUL");
    expect(messageOf<std::invalid_argument>("hi", R"({"unknown":true})").rfind("Invalid message parser options: ", 0) == 0,
           "rejects unknown options with invalid_argument");
    expect(messageOf<std::invalid_argument>("hi", "").rfind("Invalid message parser options: ", 0) == 0,
           "rejects empty options with invalid_argument");
  }
  std::string deep;
  for (int i = 0; i < 2000; i++) deep += "||:)";
  expect(parseToJson(deep, R"({"emoticons":true})").rfind("[", 0) == 0, "parses the deep spoiler chain");
  if (failures == 0) std::puts("ffi harness: all expectations held");
  return failures == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
