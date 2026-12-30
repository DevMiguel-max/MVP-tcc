#pragma once

enum class Delivery { Accepted, InvalidSample, Reconfigure, Retry };

inline Delivery classifyDelivery(int status) {
  if (status >= 200 && status < 300) return Delivery::Accepted;
  // Apenas 422 identifica rejeição definitiva dos dados desta amostra na API.
  if (status == 422) return Delivery::InvalidSample;
  if (status >= 400 && status < 500 && status != 408 && status != 429)
    return Delivery::Reconfigure;
  return Delivery::Retry;
}

struct RetryWindow {
  unsigned long since = 0;
  unsigned long waitMs = 0;

  bool ready(unsigned long now) const { return now - since >= waitMs; }
  void reset() { waitMs = 0; }
  void defer(unsigned long now, bool config) {
    since = now;
    const unsigned long minimum = config ? 30000UL : 5000UL;
    waitMs = waitMs >= 30000UL ? 60000UL : waitMs * 2;
    if (waitMs < minimum) waitMs = minimum;
  }
};
