#include "parser/MD4CParser.hpp"
#include "wasm/ASTSerializer.hpp"
#include <iostream>
#include <string>

int main() {
  Markdown::Md4cFlags flags;
  flags.latexMath = true;
  flags.permissiveAutolinks = true;
  flags.admonitions = true;
  std::string header;
  while (std::getline(std::cin, header)) {
    const size_t length = std::stoul(header);
    std::string markdown(length, '\0');
    std::cin.read(markdown.data(), static_cast<std::streamsize>(length));
    Markdown::MD4CParser parser;
    auto root = parser.parse(markdown, flags, true);
    std::cout << Markdown::ASTSerializer::serialize(*root) << '\n' << std::flush;
  }
  return 0;
}
