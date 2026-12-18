// Q1. Grade Calculator (If-Else)
// Write a Java program that accepts a student's marks (0–100) and prints the grade:
// Use UEW's grading scheme as your reference
// If the user enters invalid marks display "Invalid Entry"

import java.util.Scanner;

public class GP4_5261000332_1 {
    public static void main(String[] args) {
        System.out.println("Enter your marks (0-100):");
        Scanner input = new Scanner(System.in);
        byte score = input.nextByte();
        if (score > 79){
            System.out.println("A");
        }else if (score > 74) {
            System.out.println("B+");
        }else if (score > 69) {
            System.out.println("B");
        }else if (score > 64) {
            System.out.println("C+");
        }else if (score > 59) {
            System.out.println("C");
        }else if (score > 54) {
            System.out.println("D+");
        }else if (score > 49) {
            System.out.println("D");
        }else {
            System.out.println("E");
        }
        input.close();
    }
}