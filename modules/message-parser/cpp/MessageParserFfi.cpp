#include "MessageParserFfi.hpp"

#include <stdexcept>

#include "rocketchat_message_parser_ffi.h"

namespace margelo::nitro::rocketchat::messageparser {

namespace {

class OwnedOutput {
public:
  explicit OwnedOutput(MessageParserOutput output) : output_(output) {}
  ~OwnedOutput() { rocketchat_message_parser_free(output_); }
  OwnedOutput(const OwnedOutput&) = delete;
  OwnedOutput& operator=(const OwnedOutput&) = delete;

  bool ok() const { return output_.status == MessageParserStatusOk; }
  std::string text() const { return std::string(output_.bytes, output_.length); }

private:
  MessageParserOutput output_;
};

} // namespace

std::string parseToJson(const std::string& input, const std::string& optionsJson) {
  OwnedOutput output(rocketchat_message_parser_parse(input.data(), input.size(), optionsJson.data(), optionsJson.size()));
  if (!output.ok()) {
    throw std::runtime_error(output.text());
  }
  return output.text();
}

} // namespace margelo::nitro::rocketchat::messageparser
