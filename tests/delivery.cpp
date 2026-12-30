// g++ -std=c++17 tests/delivery.cpp -o /tmp/delivery && /tmp/delivery
#include "../firmware/src/delivery.h"
#include <cassert>
#include <initializer_list>
#include <climits>

int main() {
  for (int code : {200, 201, 204}) assert(classifyDelivery(code) == Delivery::Accepted);
  assert(classifyDelivery(422) == Delivery::InvalidSample);
  for (int code : {400, 401, 403, 404, 409, 415})
    assert(classifyDelivery(code) == Delivery::Reconfigure);
  for (int code : {-1, 0, 301, 408, 429, 500, 503})
    assert(classifyDelivery(code) == Delivery::Retry);
  RetryWindow retry;
  for (auto wait : {5000UL, 10000UL, 20000UL, 40000UL, 60000UL, 60000UL}) {
    retry.defer(ULONG_MAX - 10, false);
    assert(!retry.ready(ULONG_MAX - 10 + wait - 1));
    assert(retry.ready(ULONG_MAX - 10 + wait));
  }
  retry.reset();
  retry.defer(100, true);
  assert(!retry.ready(30099) && retry.ready(30100));
}
