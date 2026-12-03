#pragma once

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
  MessageParserStatusOk = 0,
  MessageParserStatusFailed = 1,
} MessageParserStatus;

typedef struct {
  MessageParserStatus status;
  char* bytes;
  size_t length;
} MessageParserOutput;

MessageParserOutput rocketchat_message_parser_parse(const char* input, size_t input_length, const char* options_json,
                                                    size_t options_json_length);

void rocketchat_message_parser_free(MessageParserOutput output);

#ifdef __cplusplus
}
#endif
