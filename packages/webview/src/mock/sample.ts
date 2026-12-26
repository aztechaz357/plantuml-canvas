export const SAMPLE = `@startuml
' 図にしない行は、そのまま残る
skinparam classAttributeIconSize 0
title 注文のモデル

package "ドメイン" as domain {
  class User {
    -id : int
    -name : String
    +rename(name : String) : void
  }
  class Order {
    -items : List<Item>
    +total() : int
  }
  enum Status {
    OPEN
    CLOSED
  }
}

interface OrderRepository {
  +find(id : int) : Order
}
class SqlOrderRepository

User "1" --> "0..*" Order : 発注する
Order --> Status
OrderRepository <|.. SqlOrderRepository
OrderRepository ..> Order
@enduml
`;
